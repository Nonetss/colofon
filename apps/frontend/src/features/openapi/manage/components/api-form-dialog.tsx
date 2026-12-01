import { type SyntheticEvent, useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { SegmentedPicker } from "@/components/shared/form/choice/segmented-picker"
import { FormDialog } from "@/components/shared/form/dialog/form-dialog"
import { FormField } from "@/components/shared/form/field/field-label"
import {
  FieldError,
  FormSection,
  invalid,
} from "@/components/shared/form/field/form-parts"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { ApiDocumentField } from "@/features/openapi/manage/components/api-document-field"
import { ApiKeyParts } from "@/features/openapi/manage/components/api-key-parts"
import { ApiReadTagsField } from "@/features/openapi/manage/components/api-read-tags-field"
import {
  useOpenApiCreate,
  useOpenApiShare,
  useOpenApiUpdate,
} from "@/features/openapi/manage/hooks/use-openapi"
import {
  type ApiFormValues,
  apiCreateInput,
  apiFormFrom,
  apiFormProblems,
  apiUpdateInput,
  CLIENT_AUTH_OPTIONS,
  CREDENTIAL_OPTIONS,
  documentServerOf,
  emptyApiForm,
  isCredentialChoice,
  needsSecret,
  SOURCE_OPTIONS,
} from "@/features/openapi/manage/model/openapi-forms"
import type { OpenApiItem } from "@/features/openapi/manage/model/types"
import {
  SharingField,
  sameOrganizations,
} from "@/features/profile/organizations"
import {
  type UseDialogFormReturn,
  useDialogForm,
} from "@/hooks/dialog/use-dialog-form"
import { useOnOpen } from "@/hooks/dialog/use-on-open"

type Form = UseDialogFormReturn<ApiFormValues>

/** The fields a refusal of the form can point at. */
const PROBLEM_FIELDS = [
  "name",
  "specUrl",
  "document",
  "baseUrl",
  "token",
  "headerName",
  "paramName",
  "value",
  "username",
  "password",
  "parts",
  "tokenUrl",
  "clientId",
  "clientSecret",
  "scope",
  "readTags",
] as const

function dialogCopy(api: OpenApiItem | null) {
  if (api === null) return { title: "Nueva API", submit: "Dar de alta" }
  return { title: `Editar ${api.name}`, submit: "Guardar" }
}

function initialSharing(api: OpenApiItem | null): string[] {
  if (api === null) return []
  return api.organizations.map((each) => each.id)
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message !== "") return error.message
  return "No se pudo guardar la API"
}

/** What an empty secret input means while editing: keep the stored one. */
function keepHint(keeps: boolean, what: string): string | undefined {
  if (!keeps) return undefined
  return `Déjalo vacío para conservar ${what}.`
}

function TextInput({
  id,
  label,
  placeholder,
  value,
  onChange,
  problem,
  hint,
}: {
  id: string
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  problem: string | undefined
  hint?: string
}) {
  return (
    <FormField label={label} htmlFor={id} hint={hint}>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="font-mono"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={invalid(problem)}
      />
      <FieldError message={problem} />
    </FormField>
  )
}

/** A write-only input: never filled with what is stored. */
function SecretInput({
  id,
  label,
  hint,
  value,
  onChange,
  problem,
}: {
  id: string
  label: string
  hint: string | undefined
  value: string
  onChange: (value: string) => void
  problem: string | undefined
}) {
  return (
    <FormField label={label} htmlFor={id} hint={hint}>
      <Input
        id={id}
        type="password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="new-password"
        className="font-mono"
        aria-invalid={invalid(problem)}
      />
      <FieldError message={problem} />
    </FormField>
  )
}

/**
 * An OAuth2 client credentials grant: where the access token is asked for,
 * the client, its secret and how it authenticates. The platform asks for
 * the token and renews it.
 */
function OAuth2Fields({ form, keeps }: { form: Form; keeps: boolean }) {
  const { values, errors } = form
  return (
    <div className="space-y-4">
      <TextInput
        id="api-token-url"
        label="URL del token"
        placeholder="https://sso.example.com/realms/master/protocol/openid-connect/token"
        value={values.tokenUrl}
        onChange={(next) => form.set("tokenUrl", next)}
        problem={errors.tokenUrl}
        hint="La plataforma pide aquí el token de acceso, sin seguir redirecciones, y lo renueva antes de que caduque."
      />
      <div className="grid gap-4 @xl:grid-cols-2">
        <TextInput
          id="api-client-id"
          label="Client id"
          placeholder="colofon"
          value={values.clientId}
          onChange={(next) => form.set("clientId", next)}
          problem={errors.clientId}
        />
        <SecretInput
          id="api-client-secret"
          label="Client secret"
          hint={keepHint(
            keeps,
            "el client secret guardado; si cambias la URL del token, hay que escribirlo otra vez"
          )}
          value={values.clientSecret}
          onChange={(next) => form.set("clientSecret", next)}
          problem={errors.clientSecret}
        />
      </div>
      <div className="grid gap-4 @xl:grid-cols-2">
        <TextInput
          id="api-scope"
          label="Scope"
          placeholder="Opcional"
          value={values.scope}
          onChange={(next) => form.set("scope", next)}
          problem={errors.scope}
          hint="Vacío para el que da el servidor por defecto."
        />
        <FormField label="Cómo se identifica el client">
          <SegmentedPicker
            label="Cómo se identifica el client"
            options={CLIENT_AUTH_OPTIONS}
            value={values.clientAuth}
            onChange={(next) => form.set("clientAuth", next)}
            columns={2}
          />
        </FormField>
      </div>
    </div>
  )
}

/** The inputs of the chosen credential: where it goes and its value. */
function CredentialFields({ form, keeps }: { form: Form; keeps: boolean }) {
  const { values, errors } = form
  const kind = values.credentialKind
  if (kind === "none") return null
  if (kind === "oauth2") return <OAuth2Fields form={form} keeps={keeps} />
  if (kind === "custom") {
    return (
      <ApiKeyParts
        parts={values.parts}
        onChange={(next) => form.set("parts", next)}
        keeps={keeps}
        problem={errors.parts}
      />
    )
  }
  if (kind === "bearer") {
    return (
      <SecretInput
        id="api-token"
        label="Token"
        hint={keepHint(keeps, "el token guardado")}
        value={values.token}
        onChange={(next) => form.set("token", next)}
        problem={errors.token}
      />
    )
  }
  if (kind === "basic") {
    return (
      <div className="grid gap-4 @xl:grid-cols-2">
        <TextInput
          id="api-username"
          label="Usuario"
          placeholder="ana"
          value={values.username}
          onChange={(next) => form.set("username", next)}
          problem={errors.username}
        />
        <SecretInput
          id="api-password"
          label="Contraseña"
          hint={keepHint(keeps, "la contraseña guardada")}
          value={values.password}
          onChange={(next) => form.set("password", next)}
          problem={errors.password}
        />
      </div>
    )
  }
  return (
    <div className="grid gap-4 @xl:grid-cols-2">
      {kind === "header" && (
        <TextInput
          id="api-header"
          label="Cabecera"
          placeholder="X-Api-Key"
          value={values.headerName}
          onChange={(next) => form.set("headerName", next)}
          problem={errors.headerName}
        />
      )}
      {kind === "query" && (
        <TextInput
          id="api-param"
          label="Parámetro"
          placeholder="api_key"
          value={values.paramName}
          onChange={(next) => form.set("paramName", next)}
          problem={errors.paramName}
          hint="Va en la URL de cada llamada; si la API lo admite, mejor una cabecera."
        />
      )}
      <SecretInput
        id="api-key-value"
        label="API key"
        hint={keepHint(keeps, "la key guardada")}
        value={values.value}
        onChange={(next) => form.set("value", next)}
        problem={errors.value}
      />
    </div>
  )
}

/** A switch with what turning it on means, as one clickable card. */
function OptionCard({
  id,
  title,
  description,
  checked,
  onChange,
}: {
  id: string
  title: string
  description: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer flex-col gap-1.5 rounded-lg border p-3 transition-colors hover:bg-muted/40 has-data-checked:border-foreground"
    >
      <span className="flex items-center justify-between gap-2">
        <Text variant="title">{title}</Text>
        <Switch
          id={id}
          checked={checked}
          onCheckedChange={onChange}
          className="data-checked:bg-foreground"
        />
      </span>
      <Text variant="compact" tone="muted">
        {description}
      </Text>
    </label>
  )
}

/** What the base URL field asks for, by where the document comes from. */
function baseUrlHint(values: ApiFormValues, server: string | null): string {
  if (server !== null && values.baseUrl === "") {
    return `Vacía: las llamadas van a ${server}, el servidor del documento. Escribe otra para cambiarlo.`
  }
  if (values.source === "document") {
    return "A dónde van las llamadas. Opcional solo si el documento declara un servidor con la dirección completa."
  }
  return "Opcional: a dónde van las llamadas, si no es el primer servidor del documento. La API key solo se envía al descargar el documento si está en ese mismo origen."
}

/** The address in use, or an example when there is none yet. */
function baseUrlPlaceholder(server: string | null): string {
  if (server !== null) return server
  return "https://grafana.acme.lan/api"
}

/** Where the document comes from, with its URL or its text. */
function DocumentFields({
  form,
  api,
}: {
  form: Form
  api: OpenApiItem | null
}) {
  const { values, errors } = form
  return (
    <>
      <SegmentedPicker
        label="De dónde viene el documento"
        options={SOURCE_OPTIONS}
        value={values.source}
        onChange={(next) => form.set("source", next)}
        columns={2}
      />
      {values.source === "url" && (
        <TextInput
          id="api-spec-url"
          label="URL del documento OpenAPI"
          placeholder="https://grafana.acme.lan/public/openapi3.json"
          value={values.specUrl}
          onChange={(next) => form.set("specUrl", next)}
          problem={errors.specUrl}
          hint="JSON o YAML; OpenAPI 3.0, 3.1 o Swagger 2.0. También vale una página de referencia que lo lleve dentro, como la de Scalar."
        />
      )}
      {values.source === "document" && (
        <ApiDocumentField
          api={api}
          value={values.document}
          onChange={(next) => form.set("document", next)}
          problem={errors.document}
        />
      )}
    </>
  )
}

/**
 * Registers an API from its OpenAPI document with its own credential, or
 * edits one when `api` is given. The token, value, password or client
 * secret is write-only: on edit it starts empty and keeps the stored one
 * unless something is typed. Saving reads the document (downloading it, from a
 * URL), so a refusal (a text or address that doesn't hold one, a document
 * without servers) is shown next to the form and the dialog stays open.
 */
export function ApiFormDialog({
  open,
  onOpenChange,
  api,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  api: OpenApiItem | null
}) {
  const create = useOpenApiCreate()
  const update = useOpenApiUpdate()
  const share = useOpenApiShare()
  const initial = api === null ? undefined : apiFormFrom(api)
  const form = useDialogForm(open, emptyApiForm(), initial)
  const [refusal, setRefusal] = useState<string | null>(null)
  useOnOpen(open, () => setRefusal(null))
  const copy = dialogCopy(api)
  const { values, errors } = form
  const pending = create.isPending || update.isPending || share.isPending
  const keeps = !needsSecret(api, values)

  const save = () => {
    if (api === null) return create.mutateAsync(apiCreateInput(values))
    return update.mutateAsync(apiUpdateInput(api, values))
  }

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    form.clearErrors()
    setRefusal(null)
    const problems = apiFormProblems(api, values)
    for (const field of PROBLEM_FIELDS) {
      const message = problems[field]
      if (message !== undefined) form.setError(field, message)
    }
    if (Object.keys(problems).length > 0) return
    try {
      const saved = await save()
      if (!sameOrganizations(initialSharing(api), values.organizationIds)) {
        await share.mutateAsync({
          id: saved.id,
          organizationIds: values.organizationIds,
        })
      }
      onOpenChange(false)
    } catch (error) {
      // The mutation toasted it too; the form keeps it in view to fix.
      setRefusal(messageOf(error))
    }
  }

  return (
    <FormDialog<ApiFormValues>
      open={open}
      onOpenChange={onOpenChange}
      title={copy.title}
      description="Tu IA llama a sus operaciones por el MCP con su API key, sin verla. Al guardar, la plataforma lee su documento OpenAPI y lo guarda."
      onSubmit={handleSubmit}
      isPending={pending}
      submitLabel={copy.submit}
      className="sm:max-w-2xl"
    >
      <div className="@container space-y-5">
        <FormSection title="Identidad">
          <div className="grid gap-4 @xl:grid-cols-2">
            <TextInput
              id="api-name"
              label="Nombre"
              placeholder="grafana"
              value={values.name}
              onChange={(next) => form.set("name", next)}
              problem={errors.name}
            />
            <FormField label="Descripción" htmlFor="api-description">
              <Input
                id="api-description"
                value={values.description}
                onChange={(event) =>
                  form.set("description", event.target.value)
                }
                placeholder="Opcional. Para qué es; el agente la lee"
              />
            </FormField>
          </div>
        </FormSection>

        <FormSection title="Documento">
          <DocumentFields form={form} api={api} />
          <TextInput
            id="api-base-url"
            label="URL base"
            placeholder={baseUrlPlaceholder(documentServerOf(api))}
            value={values.baseUrl}
            onChange={(next) => form.set("baseUrl", next)}
            problem={errors.baseUrl}
            hint={baseUrlHint(values, documentServerOf(api))}
          />
          <OptionCard
            id="api-self-signed"
            title="Aceptar certificado sin verificar"
            description="Para HTTPS autofirmado o con la cadena incompleta. Quien intercepte la conexión podría leer la API key: actívalo solo en una red de confianza."
            checked={values.allowSelfSigned}
            onChange={(checked) => form.set("allowSelfSigned", checked)}
          />
        </FormSection>

        <FormSection title="Autenticación">
          <FormField label="Cómo se envía la key" htmlFor="api-credential-kind">
            <Select
              items={CREDENTIAL_OPTIONS}
              value={values.credentialKind}
              onValueChange={(next) => {
                if (next !== null && isCredentialChoice(next)) {
                  form.set("credentialKind", next)
                }
              }}
            >
              <SelectTrigger id="api-credential-kind" className="w-full">
                <SelectValue>
                  {
                    CREDENTIAL_OPTIONS.find(
                      (option) => option.value === values.credentialKind
                    )?.label
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {CREDENTIAL_OPTIONS.map((option) => (
                  <SelectItem
                    key={option.value}
                    value={option.value}
                    label={option.label}
                  >
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <CredentialFields form={form} keeps={keeps} />
          <OptionCard
            id="api-allow-write"
            title="Permitir escritura"
            description="Sin ella, el agente solo puede llamar a operaciones GET, HEAD y OPTIONS, y a las de sus etiquetas de lectura."
            checked={values.allowWrite}
            onChange={(checked) => form.set("allowWrite", checked)}
          />
          <ApiReadTagsField
            api={api}
            value={values.readTags}
            onChange={(next) => form.set("readTags", next)}
            problem={errors.readTags}
          />
        </FormSection>

        <FormSection title="Compartir">
          <SharingField
            value={values.organizationIds}
            onChange={(next) => form.set("organizationIds", next)}
            hint="Los agentes de sus miembros pueden llamarla con su key sin verla, mientras sigas en la organización. Solo tú la editas."
            emptyText="No perteneces a ninguna organización, así que solo tu IA la llama."
          />
        </FormSection>

        {refusal !== null && <FieldError message={refusal} />}
      </div>
    </FormDialog>
  )
}
