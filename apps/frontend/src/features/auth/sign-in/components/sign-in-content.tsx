import { AppLogo } from "@/components/shared/brand/app-logo"
import { inlineLinkClass } from "@/components/shared/brand/inline-link"
import { Text, textVariants } from "@/components/shared/brand/typography"
import { FormField } from "@/components/shared/form/field/field-label"
import { AppLink } from "@/components/ui/app-link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Marker, MarkerContent } from "@/components/ui/marker"
import { useAuthConfig } from "@/features/auth/sign-in/hooks/use-auth-config"
import { useSignIn } from "@/features/auth/sign-in/hooks/use-sign-in"
import { getIcon } from "@/lib/icons/registry"
import { cn } from "@/lib/utils"

const LoadingIcon = getIcon("status", "loading")
const SsoIcon = getIcon("auth", "sso")

const ERROR_ID = "sign-in-error"

export function SignInContent() {
  const {
    email,
    setEmail,
    password,
    setPassword,
    error,
    loading,
    submit,
    oidcLoading,
    signInWithOidc,
  } = useSignIn()
  const { data: authConfig } = useAuthConfig()

  const invalid = error ? true : undefined
  const describedBy = error ? ERROR_ID : undefined
  const submitContent = loading ? (
    <>
      <LoadingIcon className="size-4 animate-spin" aria-hidden="true" />
      Entrando…
    </>
  ) : (
    "Entrar"
  )
  const ssoContent = oidcLoading ? (
    <>
      <LoadingIcon className="size-4 animate-spin" aria-hidden="true" />
      Conectando…
    </>
  ) : (
    <>
      <SsoIcon className="size-4" aria-hidden="true" />
      Continuar con SSO
    </>
  )

  return (
    <div className="dash-enter mx-auto flex w-full max-w-sm flex-col gap-8">
      <header className="flex flex-col gap-6">
        <AppLogo alt="" size={36} className="dash-pop" />
        <div className="flex flex-col gap-2">
          <h1 className={textVariants({ role: "display" })}>Iniciar sesión</h1>
          <Text as="p" variant="meta" tone="muted">
            Introduce tu email para acceder a tu cuenta.
          </Text>
        </div>
      </header>

      <div>
        <form onSubmit={submit} className="space-y-5">
          <FormField label="Email" htmlFor="email">
            <Input
              id="email"
              type="email"
              required
              autoComplete="email"
              disabled={loading}
              aria-invalid={invalid}
              aria-describedby={describedBy}
              placeholder="tu@ejemplo.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </FormField>

          <FormField label="Contraseña" htmlFor="password">
            <Input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              disabled={loading}
              aria-invalid={invalid}
              aria-describedby={describedBy}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </FormField>

          {Boolean(error) && (
            <Text
              as="p"
              variant="meta"
              tone="destructive"
              id={ERROR_ID}
              role="alert"
            >
              {error}
            </Text>
          )}

          <Button type="submit" className="w-full" disabled={loading}>
            {submitContent}
          </Button>
        </form>

        {Boolean(authConfig?.ssoEnabled) && (
          <>
            <Marker
              variant="separator"
              className={cn(
                "my-4",
                textVariants({ role: "compact", tone: "muted" })
              )}
            >
              <MarkerContent>o</MarkerContent>
            </Marker>

            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={oidcLoading}
              onClick={signInWithOidc}
            >
              {ssoContent}
            </Button>
          </>
        )}
      </div>

      <div className="border-t pt-5">
        <Text as="p" variant="compact" tone="muted" className="w-full">
          ¿No tienes cuenta?{" "}
          <AppLink href="/signup" className={inlineLinkClass}>
            Regístrate
          </AppLink>
        </Text>
      </div>
    </div>
  )
}
