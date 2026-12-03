import { afterEach, describe, expect, it, vi } from 'vitest'
import { request, setApiBaseUrl } from './client'
import { isApiError } from './errors'

const reply = (status: number, body: string, type: string) =>
  vi.fn(async () => new Response(body, { status, headers: { 'content-type': type } }))

describe('API client errors', () => {
  afterEach(() => vi.unstubAllGlobals())
  setApiBaseUrl('http://localhost/api/v1')

  it('says the API is unreachable when something else answers', async () => {
    vi.stubGlobal('fetch', reply(502, '<html>Bad gateway</html>', 'text/html'))
    const e = await request('GET', '/config').catch((err: unknown) => err)
    expect(isApiError(e, 'NETWORK')).toBe(true)
    vi.stubGlobal('fetch', reply(404, '<html>Not found</html>', 'text/html'))
    expect(
      isApiError(await request('GET', '/config').catch((err: unknown) => err), 'NETWORK'),
    ).toBe(true)
  })

  it('keeps the API’s own error codes', async () => {
    vi.stubGlobal(
      'fetch',
      reply(
        404,
        JSON.stringify({ statusCode: 404, code: 'NOT_FOUND', message: 'Item not found.' }),
        'application/json',
      ),
    )
    const e = await request('GET', '/vault/items/x').catch((err: unknown) => err)
    expect(isApiError(e, 'NOT_FOUND')).toBe(true)
  })
})
