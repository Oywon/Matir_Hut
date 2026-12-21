// SQLite returns naive UTC timestamps. Hosted PostgreSQL and cached responses include an offset.
export function marketTime(value:string) {
  const raw=/T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/i.test(value)?value+'Z':value
  return new Date(raw)
}
export function dhakaDay(){
  return new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Dhaka'})
}
