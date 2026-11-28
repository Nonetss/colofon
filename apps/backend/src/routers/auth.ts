import { handleAuthRequest } from "@nonete/api/server"
import { auth } from "@nonete/auth"
import { Hono } from "hono"

const router = new Hono()

router.on(["POST", "GET"], "/api/auth/*", (c) =>
  handleAuthRequest(c.req.raw, auth.handler)
)

export default router
