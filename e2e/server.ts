import { preview } from 'vite'

export default async function startServer() {
  const origin = process.env.TEST_API_ORIGIN
  if (!origin || !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error('Use npm run test:browser')
  const server = await preview({ preview: {
    host: '127.0.0.1', port: 4182, strictPort: true, proxy: { '/api': origin },
  } })
  return () => server.close()
}
