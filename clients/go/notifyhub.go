// Package notifyhub 提供零外部依赖的 NotifyHub Go 客户端。
// 支持 Bearer Token、HMAC-SHA256、单行 DSN 及 panic 恢复告警。
package notifyhub

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

type Link struct {
	Text string `json:"text"`
	URL  string `json:"url"`
}

type Message struct {
	Target   string         `json:"target,omitempty"`
	Project  string         `json:"project,omitempty"`
	Level    string         `json:"level,omitempty"`
	Title    string         `json:"title,omitempty"`
	Message  string         `json:"message,omitempty"`
	Tags     []string       `json:"tags,omitempty"`
	Metadata map[string]any `json:"metadata,omitempty"`
	Silent   *bool          `json:"silent,omitempty"`
	DedupKey string         `json:"dedup_key,omitempty"`
	DedupTTL int            `json:"dedup_ttl,omitempty"`
	Link     *Link          `json:"link,omitempty"`
	Template string         `json:"template,omitempty"`
	Vars     map[string]any `json:"vars,omitempty"`
}

type Response struct {
	OK             bool   `json:"ok"`
	Filtered       bool   `json:"filtered,omitempty"`
	Deduplicated   bool   `json:"deduplicated,omitempty"`
	QueuedForRetry bool   `json:"queued_for_retry,omitempty"`
	Error          string `json:"error,omitempty"`
	Code           int    `json:"code,omitempty"`
}

type Client struct {
	Endpoint       string
	Token          string
	HMACSecret     string
	DefaultProject string
	DefaultTarget  string
	HTTPClient     *http.Client
}

func NewClient(baseURL, token, defaultProject string) *Client {
	cleaned := strings.TrimRight(baseURL, "/")
	endpoint := cleaned
	if !strings.HasSuffix(cleaned, "/v1/notify") && !strings.HasSuffix(cleaned, "/notify") {
		endpoint = cleaned + "/v1/notify"
	}
	return &Client{
		Endpoint:       endpoint,
		Token:          token,
		DefaultProject: defaultProject,
		HTTPClient:     &http.Client{Timeout: 5 * time.Second},
	}
}

// FromDSN 从单行 DSN 初始化：
// https://nh_your_key@notice.example.com/v1/notify?project=my-app&target=default
func FromDSN(dsn string) (*Client, error) {
	u, err := url.Parse(dsn)
	if err != nil {
		return nil, err
	}
	token := ""
	if u.User != nil {
		token = u.User.Username()
	}
	cleanedPath := strings.TrimRight(u.Path, "/")
	baseURL := fmt.Sprintf("%s://%s%s", u.Scheme, u.Host, cleanedPath)
	q := u.Query()
	client := NewClient(baseURL, token, q.Get("project"))
	client.DefaultTarget = q.Get("target")
	return client, nil
}

func (c *Client) Notify(ctx context.Context, msg Message) (*Response, error) {
	if msg.Project == "" {
		msg.Project = c.DefaultProject
	}
	if msg.Target == "" {
		msg.Target = c.DefaultTarget
	}
	if msg.Level == "" && msg.Template == "" {
		msg.Level = "info"
	}

	rawBody, err := json.Marshal(msg)
	if err != nil {
		return nil, err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.Endpoint, bytes.NewReader(rawBody))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json; charset=UTF-8")

	if c.Token != "" {
		req.Header.Set("Authorization", "Bearer "+c.Token)
	} else if c.HMACSecret != "" {
		ts := strconv.FormatInt(time.Now().Unix(), 10)
		mac := hmac.New(sha256.New, []byte(c.HMACSecret))
		mac.Write([]byte(ts + "."))
		mac.Write(rawBody)
		req.Header.Set("X-Timestamp", ts)
		req.Header.Set("X-Signature-256", "sha256="+hex.EncodeToString(mac.Sum(nil)))
	} else {
		return nil, errors.New("notifyhub: either Token or HMACSecret must be set")
	}

	httpClient := c.HTTPClient
	if httpClient == nil {
		httpClient = &http.Client{Timeout: 5 * time.Second}
	}

	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 16*1024))
	if err != nil {
		return nil, err
	}

	var parsed Response
	_ = json.Unmarshal(respBytes, &parsed)
	if resp.StatusCode >= 400 {
		return &parsed, fmt.Errorf("notifyhub: status %d (%s)", resp.StatusCode, parsed.Error)
	}
	return &parsed, nil
}

// RecoverAndNotify 可用于 defer client.RecoverAndNotify(context.Background(), "worker-task")
func (c *Client) RecoverAndNotify(ctx context.Context, taskName string) {
	if r := recover(); r != nil {
		_, _ = c.Notify(ctx, Message{
			Level:    "critical",
			Title:    fmt.Sprintf("%s 发生 Panic", taskName),
			Message:  fmt.Sprintf("panic: %v", r),
			DedupKey: "panic:" + taskName,
		})
		panic(r)
	}
}
