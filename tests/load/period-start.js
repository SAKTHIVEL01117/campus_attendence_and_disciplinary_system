import http from "k6/http";
import { check, sleep } from "k6";

// Usage:
// k6 run -e BASE_URL=https://campus-api-staging.workers.dev -e STAFF_TOKEN=<bearer> -e SLOT_ID=<uuid> tests/load/period-start.js
export const options = {
  scenarios: {
    period_start: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "15s", target: 50 },
        { duration: "30s", target: 100 },
        { duration: "15s", target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
  },
};

const BASE_URL = __ENV.BASE_URL || "http://localhost:8787";
const TOKEN = __ENV.STAFF_TOKEN || "";

export default function () {
  const headers = {
    Authorization: `Bearer ${TOKEN}`,
    "Content-Type": "application/json",
  };

  const health = http.get(`${BASE_URL}/api/v1/health`);
  check(health, { "health 200": (r) => r.status === 200 });

  if (TOKEN) {
    const today = http.get(`${BASE_URL}/api/v1/sessions/today`, { headers });
    check(today, { "sessions/today 200": (r) => r.status === 200 });
  }

  sleep(1);
}
