---
title: Para agentes de IA
description: Las rutas en Markdown y llms.txt, el MCP de documentación y sus herramientas, las Agent Skills que sirve el sitio y las llamadas a APIs con secretos que el agente nunca ve.
order: 4
---

Colofon sirve la misma documentación a personas y a agentes. Un agente la lee como el usuario cuya **API key** tiene, así que ve exactamente los repositorios y páginas que ese usuario ve en el lector. Cada usuario crea sus propias claves en `/me/api-keys`.

## Markdown y `llms.txt`

Cada página existe también en Markdown, el mismo texto que copia «Copiar en Markdown», con los enlaces como direcciones completas:

| Ruta | Qué es |
| --- | --- |
| `/llms.txt` | El índice para agentes ([llmstxt.org](https://llmstxt.org)): una guía del sitio, su MCP y sus skills, y luego cada página de cada repositorio como enlace a su Markdown |
| `/<slug>/llms.txt` | El índice de un repositorio |
| `<página>/llm.txt` | Una página en Markdown, p. ej. `/manual/red/dns/llm.txt` |

Aceptan una sesión o una API key en la cabecera `x-api-key`:

```bash
curl -H "x-api-key: $COLOFON_KEY" https://docs.example.com/llms.txt
```

Sin clave, `/llms.txt` responde igualmente con la guía y las skills de la plataforma, pero no nombra ningún repositorio; el resto de rutas responde `401` con una explicación breve.

## El MCP de documentación

El backend sirve un servidor MCP en `/mcp` (Streamable HTTP, sin estado), llamado `colofon`. Cada herramienta se ejecuta como el usuario de la clave, con las mismas comprobaciones de acceso que el lector.

- `repositories`, `index`, `search`, `read`: listar los repositorios, obtener el índice `llms.txt`, buscar páginas por sus palabras y leer una página (o una `#sección`) en Markdown.
- `entity`: una entidad del catálogo con sus campos, las páginas que la citan y las entidades que apuntan a ella.
- `skills`, `skill`: listar las Agent Skills y leer una.
- `my_repositories`, `add_repository`, `update_repository`, `sync`: los repositorios propios del usuario y sus credenciales guardadas (nunca los tokens), añadir uno, cambiar su nombre, URL, rama, carpeta o credencial, y sincronizar uno al momento tras un push en vez de esperar al refresco de cinco minutos.
- `list_files`, `read_files`, `commit_files`: editar la documentación y publicarla sin clonar nada (más abajo).
- `secrets`, `request`: solo si el servidor tiene definida `SECRETS_ENCRYPTION_KEY` (más abajo).
- `ssh_servers`, `ssh_credentials`, `ssh_save_server`, `ssh_delete_server`, `ssh_save_group`, `ssh_delete_group`, `ssh`: también solo con `SECRETS_ENCRYPTION_KEY` definida (más abajo).
- `mcp_servers`, `mcp_tools`, `mcp_call`: solo si el servidor tiene configurado el ejecutor de MCP. Listan los servidores MCP que un administrador instaló en el sitio (los suyos o los compartidos por una organización), muestran las herramientas de uno y llaman a una, así que un agente conectado solo a Colofon los usa sin instalar nada.
- `mcp_config`, `mcp_save_config`: solo para un administrador, con el ejecutor de MCP configurado. Leen y reemplazan el JSON de sus servidores, con los valores de `env` ocultos como `***`. Con ellas, la API key de un administrador puede instalar servidores, es decir, ejecutar comandos en el ejecutor.

El diálogo de la API key da la configuración de cada cliente con la clave nueva ya puesta. Para Claude Code:

```bash
claude mcp add --transport http colofon https://docs.example.com/mcp --header "x-api-key: <tu clave>"
```

Para Cursor y la mayoría de clientes, el JSON `mcpServers`:

```json
{
  "mcpServers": {
    "colofon": {
      "url": "https://docs.example.com/mcp",
      "headers": { "x-api-key": "<tu clave>" }
    }
  }
}
```

Codex lee la misma dirección y cabecera de una entrada `[mcp_servers.colofon]` en su `config.toml`.

## Editar desde el MCP

Un agente puede cambiar la documentación sin descargar el repositorio: lista sus archivos con `list_files`, lee su fuente con `read_files` y publica con `commit_files`. La plataforma trabaja sobre una copia temporal de la rama, valida el sitio, hace el commit, lo sube con la credencial del repositorio y lo sincroniza. Nunca fuerza el push: si la rama cambió desde que se leyó, el agente tiene que volver a leer.

**Quién puede editar**, por defecto:

- El propietario, en sus repositorios.
- Los miembros de las organizaciones con las que se comparte. Al compartir, el propietario puede dejar cada organización en «Solo leer».
- Los administradores, en los repositorios de la plataforma.

Cada repositorio tiene además el interruptor **Permitir editar desde el MCP**: apagado, no lo edita nadie. Ese interruptor y los permisos de cada organización solo se cambian desde el navegador; con una API key tampoco se puede borrar ni cambiar la URL de un repositorio bloqueado, y el bloqueo alcanza a los repositorios del mismo propietario con el mismo remoto.

**Qué se puede cambiar:** solo los archivos de contenido de la carpeta del repositorio (`doc.config.yaml`, `menu.yaml`, `questions.md`, `docs/`, `catalog/`, `diagrams/`, `styles/` y `skills/`), nunca el resto del repositorio git. No se suben imágenes ni otros binarios. Un cambio que rompa la configuración del sitio se rechaza; otros problemas se avisan con el resultado.

**El commit** lleva el nombre y el correo de la persona en la plataforma como autor, y termina en `Edited-by: Nombre <correo>`. El push sale con la credencial del repositorio, así que el servidor git lo atribuye a su dueño.

Ten en cuenta que:

- La credencial guardada necesita permiso de **escritura**; con uno de solo lectura el push falla.
- Quien tenga una API key tuya puede publicar en tus repositorios git, y los miembros de una organización con permiso de edición publican con tu credencial.
- Los repositorios que ya estaban compartidos pasan a poder editarse al actualizar: pon en «Solo leer» lo que no deba cambiarse.
- En un repositorio alojado, ni el permiso ni el interruptor limitan `git push`, porque su URL no pide credenciales.

## Agent Skills

El sitio sirve [Agent Skills](https://agentskills.io) en `/.well-known/agent-skills/index.json`, con un digest por skill:

- **Las de la plataforma**, a todo el mundo: `colofon` (cómo trabajar con el sitio y sus herramientas) y las skills de escritura `colofon-*` (ver [Escribir contenido](../content/)).
- **Las de cada repositorio**, de su carpeta `skills/`, como `<slug>-<nombre>`, solo a quien puede leer ese repositorio.

**Skills para tu IA** (`/me/skills`) tiene un texto para pegar en la IA. Apunta al procedimiento de configuración de `/llms.txt`: la IA descarga el índice, instala cada skill que lista tras comprobar su digest y pregunta si conectar también el MCP. Repetirlo actualiza las skills cuyo digest cambió.

## Secretos sin exponerlos

Un agente necesita a menudo una credencial para actuar sobre lo que describe la documentación (un token de API, un usuario y una contraseña). Colofon le deja usarla **sin verla nunca**.

1. El usuario guarda un secreto en **Secretos** (`/me/secrets`): un nombre, una descripción para el agente, uno o más campos con sus valores, los orígenes a los que se puede enviar y si permite métodos de escritura o placeholders en la URL o el cuerpo. Los valores se guardan cifrados y no se vuelven a mostrar.
2. El agente lista los secretos con `secrets` (nombres, campos y reglas, nunca valores) y llama a `request` con una petición HTTP escrita como la describe la documentación del servicio, con placeholders como `{{vortex.key}}` o `{{basic(nas.user, nas.password)}}`.
3. La plataforma comprueba el origen y las reglas, rellena los valores, envía la petición y devuelve la respuesta con cada valor usado enmascarado como `[secret:vortex.key]`.

Una petición a otro origen, o una escritura con un secreto que no la permite, se rechaza antes de enviar nada. Los secretos solo se gestionan desde una sesión del navegador: con una API key se pueden listar, pero no crear, cambiar ni borrar, ni leer su registro de uso. Cada petición enviada o rechazada queda registrada, sin cabeceras, cuerpos ni valores.

## Comandos por SSH

La misma idea llega a las máquinas que solo se gestionan por SSH: el agente ejecuta comandos en ellas **sin ver nunca la contraseña ni la clave**.

1. El usuario guarda una credencial en **SSH** (`/me/ssh`): un usuario con una contraseña, o con una clave privada y su frase de paso. Se guarda cifrada, no se vuelve a mostrar y solo se crea y se cambia en esa página.
2. El usuario, o el agente con `ssh_save_server`, da de alta un servidor: su host, su puerto, la credencial con la que entra y la clave que debe presentar el servidor (leída de él y confirmada, o pegada). Si la clave cambia, nadie se conecta hasta revisarla.
3. El agente lista los servidores con `ssh_servers` y ejecuta un comando con `ssh`. Cada llamada es una conexión nueva sin terminal; la plataforma entra, devuelve el código de salida y la salida (cortada a 64 KB por flujo, con un tiempo máximo) con la credencial tachada, y registra el comando para el propietario del servidor, nunca su entrada ni su salida.

Las credenciales se pueden compartir con una organización, y sus miembros las usan en sus propios servidores sin verlas. Los servidores solo se comparten mediante **grupos**: compartir un grupo deja a los agentes de los miembros ejecutar comandos en todos sus servidores, como `<organización>/<grupo>/<servidor>`, con la credencial de cada uno. Compartir se hace siempre desde el navegador.

Quien tenga una API key del usuario, o de un miembro de una organización con la que se comparte un grupo, puede ejecutar cualquier comando en esos servidores con el usuario de la credencial, y una API key puede dar de alta servidores con cualquier credencial que pueda usar su usuario.
