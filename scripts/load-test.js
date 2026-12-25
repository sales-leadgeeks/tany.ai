// Load test for the public API with k6 (https://k6.io).
//
//   k6 run -e API=http://localhost:8080 scripts/load-test.js
//   docker run --rm -i --network host grafana/k6 run -e API=http://localhost:8080 - < scripts/load-test.js
//
// Run it against an installation of your own that uses AI_PROVIDER=mock: every other
// provider charges for each question. The API has to accept made-up addresses, or its
// rate limits stop the test at once:
//
//   TRUSTED_PROXIES=private CHAT_MAX_CONCURRENT=200 RATE_LIMIT_STORE=postgres
//
// The results of the last run are in docs/PERFORMANCE.md.

import http from "k6/http";
import { check } from "k6";

const API = __ENV.API || "http://localhost:8080";
const SITE = __ENV.SITE || "http://localhost:3000";
const QUESTIONS = ["Berapa harga website?", "Layanan apa saja yang ada?", "How long does a landing page take?", "Ceritakan proyek terakhir"];

export const options = {
  scenarios: {
    pages: { executor: "constant-arrival-rate", exec: "knowledge", rate: Number(__ENV.PAGES || 200), timeUnit: "1s", duration: "30s", preAllocatedVUs: 50, maxVUs: 200 },
    visitors: { executor: "constant-arrival-rate", exec: "conversation", rate: Number(__ENV.CHATS || 40), timeUnit: "1s", duration: "30s", preAllocatedVUs: 50, maxVUs: 300 },
  },
  thresholds: {
    checks: ["rate>0.999"],
    "http_req_duration{name:knowledge}": ["p(95)<50"],
    "http_req_duration{name:chat}": ["p(95)<250"],
    "http_req_duration{name:history}": ["p(95)<50"],
  },
  summaryTrendStats: ["med", "p(95)", "p(99)", "max"],
};

function randomIntBetween(low, high) {
  return low + Math.floor(Math.random() * (high - low + 1));
}

function randomToken() {
  const letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_";
  return Array.from({ length: 43 }, () => letters[randomIntBetween(0, letters.length - 1)]).join("");
}

function visitor(name) {
  return {
    headers: {
      "Content-Type": "application/json",
      Origin: SITE,
      "X-Forwarded-For": `203.0.${randomIntBetween(0, 255)}.${randomIntBetween(1, 254)}`,
      "X-Visitor-Token": randomToken(),
    },
    tags: { name },
  };
}

/** What a page view costs when neither the web server nor a CDN has a copy. */
export function knowledge() {
  const response = http.get(`${API}/api/v1/knowledge-base`, visitor("knowledge"));
  check(response, { "knowledge base": (r) => r.status === 200 && r.json("profile") !== undefined });
}

/** A visitor asks twice in one conversation and then sees it in the history. */
export function conversation() {
  const params = visitor("chat");
  let chatId;
  for (let turn = 0; turn < 2; turn += 1) {
    const question = QUESTIONS[randomIntBetween(0, QUESTIONS.length - 1)];
    const response = http.post(`${API}/api/v1/chat/stream`, JSON.stringify({ question, chatId }), params);
    const done = response.body && /"done":true.*?"chatId":"([^"]+)"/.exec(response.body);
    if (!check(response, { "complete answer": (r) => r.status === 200 && Boolean(done) })) return;
    chatId = done[1];
  }
  const history = http.get(`${API}/api/v1/chats`, Object.assign(params, { tags: { name: "history" } }));
  check(history, { "conversation is in the history": (r) => r.status === 200 && r.body.includes(chatId) });
}
