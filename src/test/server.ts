import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

const BASE = 'https://api.restful-api.dev/objects'

export const handlers = [
  http.post(BASE, async ({ request }) => {
    const body = (await request.json()) as { name: string; data: Record<string, unknown> }
    return HttpResponse.json({ id: `remote-${body.data.id}`, ...body })
  }),
  http.put(`${BASE}/:id`, () => HttpResponse.json({ ok: true })),
  http.delete(`${BASE}/:id`, () => HttpResponse.json({ ok: true })),
  http.get(BASE, () => HttpResponse.json([])),
]

export const server = setupServer(...handlers)
