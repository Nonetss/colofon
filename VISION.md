# Visión

Qué es este proyecto, para qué sirve y hacia dónde va. Recoge las decisiones
tomadas al diseñarlo; el detalle técnico de lo construido está en la
[documentación del proyecto](docs/docs/index.mdx) y en las specs de
`openspec/specs/`.

## El propósito

Una **plataforma para documentar sistemas** (la infraestructura del trabajo,
un proyecto personal o cualquier otra cosa) que sirva por igual a **personas** y a
**agentes de IA**.

La idea nace de la documentación de la infraestructura del trabajo. Con su
`llms.txt`, un agente se leyó la documentación, entendió dónde estaba cada cosa
y cuál era el flujo de trabajo, y montó unas copias en Duplicati de forma
autónoma, sin que hubiera que explicarle nada. Funcionó muy bien, pero tenía
dos problemas:

1. **La estructura era improvisada.** Los catálogos de datos crecían a mano,
   cada uno con su forma y su página hecha a medida.
2. **Hubo que pasarle la contraseña de Duplicati al agente.**

Este proyecto busca lo mismo, pero con una estructura definida y **sin que la
IA vea nunca un secreto**.

## Principios

- **La plataforma no sabe nada del dominio.** Los tipos de dato (máquinas,
  servicios, frutas, proveedores…) y sus campos los declara el contenido. La
  misma plataforma vale para la infraestructura del trabajo o para una
  frutería.
- **Plataforma y contenido van en repositorios separados.** La lógica se
  actualiza sin tocar la documentación y al revés, y quien documenta trabaja
  en un repositorio sin código (o en una carpeta del repositorio de su
  proyecto). Entre los dos hay un contrato versionado (`contract: "2"` en
  `doc.config.yaml`).
- **El contenido es texto en git.** Fichas MDX, datos YAML y diagramas JSON;
  git es la fuente de verdad, con su historial, sus diffs y su revisión.
- **El backend lee el contenido en vivo.** Cambiar la documentación no exige
  reconstruir la web: el backend sincroniza el repositorio y lo sirve. La web,
  el editor y el MCP leen la misma copia.
- **El MDX no ejecuta código.** Solo Markdown y los componentes que da la
  plataforma, sin `import`, `export` ni expresiones. El servidor que lee el
  contenido es el mismo que guarda los secretos, así que el contenido nunca
  puede ejecutar nada en él.
- **Los secretos no salen de la plataforma.** Ni en el chat, ni en un fichero
  que la IA pueda leer, ni en las respuestas que recibe.

## Las piezas

| Pieza | Qué es | Estado |
| --- | --- | --- |
| Repositorios de contenido | Externos o alojados en la plataforma, de todos o de un usuario, compartibles con organizaciones | ✅ |
| Catálogo con esquemas | Tipos de dato declarados por el contenido, validados | ✅ |
| Autocompletado en el editor | Catálogo de schemas servido por el backend | ✅ |
| Web de documentación | Render de las fichas, páginas por tipo y entidad, tablas interactivas, búsqueda, `llms.txt` | ✅ |
| Diagramas | Dibujados a mano, formas con tipo que coloca la plataforma o ilustraciones SVG | ✅ Faltan los derivados del catálogo |
| Skills | Instrucciones para agentes, servidas por el sitio | ✅ |
| MCP | Leer y editar la documentación desde cualquier agente | ✅ |
| Actuar sin ver secretos | Secretos, APIs desde OpenAPI, SSH y servidores MCP alojados | ✅ |
| Avisos | Los agentes de un equipo se avisan antes de tocar algo compartido | ✅ |
| Importadores | El catálogo se rellena desde las APIs, sin pasar por el modelo | ⏳ |

### Repositorio de contenido

```
documentacion/
├── doc.config.yaml        # nombre, versión del contrato, campos extra de la cabecera
├── menu.yaml              # opcional: los grupos de la barra lateral
├── docs/                  # fichas MDX; cada carpeta es una sección con su index.mdx
├── catalog/
│   └── maquinas/
│       ├── _type.yaml     # el esquema del tipo
│       └── nas.yaml       # una entidad por fichero; el nombre es su id
├── diagrams/              # opcional: diagramas JSON o ilustraciones SVG
├── styles/                # opcional: CSS sobre los estilos de la plataforma
└── skills/                # opcional: skills propias de este sitio
```

Lo que **sí** impone la plataforma: esa forma, que las fichas lleven siempre
`title` y `description` (y si hace falta `icon`, `order` y `updated`) y los
tipos de campo. Todo lo demás, incluida la forma de organizar las fichas, lo
decide el contenido. Las convenciones de cada sitio (por ejemplo "cada servicio
tiene Qué es, Configuración actual y Observaciones") viven en sus skills y
guías, no en la plataforma.

Los repositorios de los administradores los lee cualquier usuario con sesión.
Los de un usuario solo los lee su dueño y las organizaciones con las que los
comparta, ni siquiera los administradores.

### Catálogo con esquemas

Cada tipo se declara en `catalog/<tipo>/_type.yaml`: su nombre, sus campos y
cómo se muestra. Los tipos de campo son `text`, `number`, `integer`,
`boolean`, `date`, `url`, `email`, `ip`, `page` (una página de `docs/`),
`enum`, `ref` (una entidad de otro tipo), `list` y `object`. La descripción de
cada campo la ve quien edita y la lee la IA.

- **Una entidad por fichero.** Diffs limpios, y la IA toca una cosa sin
  reescribir un YAML de miles de líneas.
- **Procedencia.** Toda entidad admite `source` (de dónde sale el dato) y
  `updated` (la fecha del dato).
- **Referencias.** Una ficha declara de qué habla con los campos que el sitio
  añade a la cabecera en `doc.config.yaml`. Eso permite, en cada entidad, la
  lista de "fichas que hablan de esto".
- **Errores en español**, con el fichero, la línea y el campo.

### Autocompletado en el editor

El backend sirve un catálogo de schemas por repositorio de la plataforma
(`/api/v1/content/schemas/<slug>`), y el editor sugiere los campos de cada
tipo, los valores de los `enum`, los ids que existen en cada referencia y las
rutas de las fichas. No se genera ni se commitea nada: un tipo o una entidad
nuevos aparecen después de sincronizar. Los repositorios de usuario no tienen
este catálogo.

### Web de documentación

El backend convierte cada ficha MDX en un árbol sin ejecutar nada y el
frontend lo pinta en el servidor, con un sidebar de secciones y fichas, un
selector de repositorio, migas, anterior y siguiente, y el índice "En esta
página". Las fichas pueden usar tres componentes de la plataforma:
`<Callout>`, `<Entities>` (una tabla del catálogo, ordenable y filtrable) y
`<Diagram>`. El catálogo genera sus propias páginas por tipo y por entidad, y
hay búsqueda en el texto de las fichas.

Si un commit rompe las declaraciones del repositorio, el sitio sigue sirviendo
las últimas válidas; los problemas de cada ficha los ven los administradores.

### Diagramas

- Cada diagrama es un **fichero JSON** en `diagrams/`. Se puede **dibujar a
  mano** (el contenido pone cada caja, cada tramo de flecha y cada zona),
  usar la cadena, que se coloca sola, o una de las **formas con tipo** que la
  plataforma coloca a partir de los datos (flujo, secuencia, línea de tiempo,
  Gantt, Sankey…). Un `.svg` es una ilustración.
- Se generan como **SVG en el servidor** (visibles sin JavaScript, en claro y
  oscuro) y son interactivos: resaltar al pasar el ratón, trazar caminos, qué
  cae si cae una pieza y una tarjeta con las conexiones de cada caja.
- Una caja puede ser **una entidad del catálogo** y coge de ella el nombre y el
  enlace.
- Pendiente: **diagramas derivados** que salgan solos de las relaciones del
  catálogo.

Se probó el layout automático (ELK) para los diagramas de arquitectura y se
dejó: no daba el control del dibujo hecho a mano. Descartados: Mermaid (poco
control sobre el estilo y la interacción) y D2 (es un binario de Go, y la
interacción habría que añadirla encima).

### Skills

Le dices a un agente "en esta web están las skills" y él las descubre, se las
trae y a partir de ahí sabe trabajar con la plataforma desde cualquier
proyecto.

- **Dos conjuntos.** Las **de la plataforma**, en `packages/api/skills/` y
  comunes a cualquier sitio: cómo se usa y cómo se escribe documentación. Y las
  **del contenido**, en `skills/` de cada repositorio.
- **Descubrimiento.** `llms.txt` las anuncia,
  `/.well-known/agent-skills/index.json` las lista y el MCP también las ofrece.
- **Finas.** Una skill descargada es una foto y se queda vieja, así que dicen
  *cómo trabajar y dónde buscar*, no *qué hay*. El conocimiento se consulta en
  vivo en el sitio.
- Los **procedimientos** son fichas normales, para personas y agentes. Las
  skills apuntan a ellas en vez de copiarlas.

### MCP

Está en `/mcp`, autenticado con las API keys de Better Auth. Todo se hace como
el dueño de la key, que puede limitarla a algunas organizaciones, a sus
recursos personales o a ciertos tipos de acción. Sirve para buscar y leer la
documentación y el catálogo, gestionar los repositorios propios, editar y
publicar con un commit, y actuar sobre servicios sin ver sus credenciales.

### Actuar sin ver secretos

La pieza central: documentar cualquier servicio sin pasarle nunca una
contraseña a la IA, sin tener que programar cada uno.

**La regla de base.** Un secreto no puede estar en ningún sitio que la IA pueda
leer: ni en el chat, ni en un `.env` local, ni en un fichero del repo (un
agente con Bash puede leer cualquier cosa del disco). Las credenciales viven
cifradas en el backend (AES-GCM, con una clave maestra en su entorno), **nunca
se vuelven a mostrar** y la IA solo tiene un mando a distancia.

El diseño inicial era una bóveda de conexiones que solo gestionaba un
administrador. Se construyó por usuario, con reparto entre organizaciones, y en
cuatro formas:

- **Secretos.** La IA escribe la petición HTTP con **referencias** en lugar de
  valores (`{{duplicati.password}}`), y la plataforma las sustituye justo antes
  de enviarla. Cada secreto fija a qué orígenes puede ir y si permite escribir.
- **APIs.** Se registran desde su documento OpenAPI, con su credencial, y se
  llaman por operación. Escribir está apagado por defecto.
- **SSH.** Comandos en los servidores registrados, sin ver la contraseña ni la
  clave.
- **Servidores MCP alojados.** Los instala un administrador y se ejecutan en un
  servicio aparte, sin acceso a la base de datos.

**Blindaje:** las peticiones no siguen redirecciones, los valores usados se
enmascaran en la respuesta (también en base64 y codificados para URL) y los
usos quedan registrados. Lo que se garantiza es que **tus credenciales** no
llegan a la IA; los secretos de terceros que devuelva un servicio no están
cubiertos.

Del diseño inicial queda pendiente:

- **Login previo**: pedir un token con la contraseña, cachearlo e inyectarlo
  (hoy, de lo que pide un token antes, solo está OAuth2 *client credentials*).
- **`generar_secreto`**: crear un secreto nuevo del que la IA solo conozca el
  nombre.
- **Filtrar la respuesta en el servidor** (jq) para no gastar tokens.
- **Redactar secretos de terceros** con reglas y detectores de formatos.

### Importadores (pendiente)

Comandos como "sincroniza los dockers desde esta API" que pidan los datos con
las credenciales de la plataforma y escriban las entidades del catálogo,
validadas contra su esquema. Los datos grandes no pasan por el modelo, y
regenerarlos es un comando en vez de una conversación.

### Más adelante

- Conectores de bases de datos en solo lectura.

## Quién lo usa

- **Tú y tus compañeros**, en la web, con login. Cada uno tiene sus
  repositorios, credenciales y organizaciones; los administradores gestionan los
  repositorios de todos, los usuarios y los servidores MCP alojados.
- **Agentes de IA**, por el MCP y las skills, con una API key que les permite
  *hacer llamadas*, no *ver secretos*.

## Qué se ha quitado de la plantilla

Este repositorio nació de la plantilla `stack`. Lo que el producto no
necesitaba se ha quitado: Loki, Tempo y OpenTelemetry, junto con el registro de
actividad y el visor de trazas. Los logs salen por la salida estándar del
contenedor. Con el lector salieron también del frontend la portada de módulos y
las pantallas de los crons; el planificador sigue en el backend y sus jobs se
gestionan por la API. El resto de la base (Better Auth, oRPC, crons,
comentarios, iconos de entidad, Docker, OpenSpec) sigue disponible.

## Dónde está cada cosa

| Qué | Dónde |
| --- | --- |
| Cómo trata la plataforma el contenido | [`docs/docs/contenido/`](docs/docs/contenido/index.mdx) |
| Cómo se escribe el contenido | Las skills `colofon-*` de `packages/api/skills/` |
| Lector (código) | `packages/content/src/pages`, `packages/api/src/v1/docs` y `apps/frontend/src/features/docs` |
| Contrato del contenido (código) | `packages/content` |
| MCP (código) | `packages/api/src/v1/mcp` |
| Specs | `openspec/specs/` |
| Cambios ya hechos y su porqué | `openspec/changes/archive/` |
| Trabajo pendiente | [`TODO.md`](TODO.md) |
