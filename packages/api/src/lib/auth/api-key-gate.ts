/** The header Better Auth reads an API key from. */
export const API_KEY_HEADER = "x-api-key"

/** The one thing a key may ask Better Auth's routes: who it is. */
const SESSION_PATH = "/api/auth/get-session"

function refusesApiKey(request: Request): boolean {
  if (!request.headers.has(API_KEY_HEADER)) return false
  if (request.method !== "GET") return true
  return new URL(request.url).pathname !== SESSION_PATH
}

/**
 * Guards Better Auth's own routes (`/api/auth/*`). Its API key plugin turns a
 * key into a session those routes take for a sign-in, so an agent holding one
 * could create more keys or invite people into its owner's organizations,
 * past what the procedures keep for the browser. A request with a key is
 * answered `403` unless it only reads its session, which the frontend does to
 * validate the key of an agent reading the documentation.
 */
export async function handleAuthRequest(
  request: Request,
  handler: (request: Request) => Promise<Response>
): Promise<Response> {
  if (!refusesApiKey(request)) return await handler(request)
  return Response.json(
    {
      code: "FORBIDDEN",
      message: "Esta operación solo está disponible desde la web",
    },
    { status: 403 }
  )
}
