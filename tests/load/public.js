// Local smoke profile. Never sends credentials, transactions or delivery requests.
import http from 'k6/http'
import { check, sleep } from 'k6'

export const options = {
  vus: 3,
  duration: '15s',
  thresholds: { http_req_failed: ['rate==0'], checks: ['rate==1'], http_req_duration: ['p(95)<500'] },
}
const base = 'http://127.0.0.1:4187/api/v1'
export default function () {
  for (const path of ['/health', '/prices/fair-range?district=Faridpur&upazila=Faridpur%20Sadar&crop=onion', '/posts']) {
    const result = http.get(base + path, { redirects: 0, timeout: '3s' })
    check(result, { '200 JSON': r => r.status === 200 && r.headers['Content-Type'].includes('application/json') })
  }
  sleep(0.5)
}
