---
title: Actualizar
description: Poner al día una instalación en marcha, fijar una versión concreta y comprobar que los repositorios de contenido siguen encajando con la plataforma.
order: 10
---

## La actualización de siempre

Desde el directorio donde están `compose.prod.yml` y `.env`:

```bash
docker compose -f compose.prod.yml --env-file .env pull
docker compose -f compose.prod.yml --env-file .env up -d --remove-orphans
```

El backend aplica las migraciones nuevas de la base de datos al arrancar y vuelve a sincronizar todos los repositorios de contenido, así que no hay ningún paso aparte. Actualiza las cuatro imágenes (gateway, frontend, backend y ejecutor de MCP) a la vez: se construyen desde el mismo commit. Antes, haz una [copia de seguridad](../deploy/#copias-de-seguridad).

Cuando una versión cambia el propio fichero compose, vuelve a descargarlo antes del `pull`:

```bash
curl -fsSL https://raw.githubusercontent.com/Nonetss/colofon/main/compose.prod.yml -o compose.prod.yml
```

## Al pasar a la 0.9.0

La 0.9.0 deja que un agente edite la documentación y la publique desde el MCP (consulta [Agentes](../agents/#editar-desde-el-mcp)). Basta con la actualización de siempre: el compose y el `.env` no cambian, y el backend aplica la migración al arrancar. Revisa antes quién podrá escribir:

- **Los repositorios que ya compartías pasan a poder editarlos** los miembros de esas organizaciones, con la credencial del repositorio. En `/me/repositories`, edita cada uno y deja en «Solo leer» las organizaciones que no deban escribir.
- **Las API keys que ya existen pueden publicar** en los repositorios que su usuario puede editar. Para impedirlo en uno, apaga «Permitir editar desde el MCP» en su formulario (los de la plataforma, en `/admin/content`).
- Para publicar, la credencial guardada necesita permiso de **escritura**. Con una de solo lectura, o sin ninguna, el push falla, aunque el repositorio sea público.
- Los repositorios alojados siguen aceptando `git push` sin credenciales: ni el permiso ni el interruptor lo limitan.

## Al pasar a la 0.8.0

La 0.8.0 añade los servidores SSH: un agente conectado al MCP ejecuta comandos en las máquinas del usuario con credenciales que nunca ve (consulta [Agentes](../agents/#comandos-por-ssh)). Basta con la actualización de siempre: el compose y el `.env` no cambian, y el backend crea las tablas nuevas al arrancar.

- Necesita `SECRETS_ENCRYPTION_KEY`, como los secretos. Sin ella, `/me/ssh` dice que SSH no está configurado y el MCP no lista las herramientas SSH.
- Las conexiones SSH las abre el propio contenedor del backend, así que tiene que llegar desde su red a los hosts y puertos de los servidores.

## Al pasar a la 0.7.0

La 0.7.0 añade los servidores MCP alojados y un servicio nuevo en el compose, `mcp-runner`. En una instalación anterior, antes del `up`:

1. Descarga de nuevo `compose.prod.yml`, con el comando de arriba.
2. Añade el token del ejecutor a `.env`. Sin él, el contenedor `mcp-runner` no arranca y se queda reiniciando:

```bash
printf 'MCP_RUNNER_TOKEN=%s\n' "$(openssl rand -hex 32)" >> .env
```

Las tablas nuevas las crea el backend al arrancar. Una instalación hecha con el script de instalación de esta versión ya trae el token.

## Fijar una versión

`compose.prod.yml` usa la etiqueta `:main` de `ghcr.io/nonetss/colofon-gateway`, `colofon-frontend`, `colofon-backend` y `colofon-mcp-runner`. Cada build de `main` se publica también como `main-<sha>`, con los ocho primeros caracteres del commit. Para quedarte en una, cambia las cuatro líneas `image:` a la misma etiqueta `main-<sha>`.

## El contrato del contenido

La plataforma y los repositorios de contenido se versionan por separado. Cada repositorio dice para qué versión del contrato está escrito en su `doc.config.yaml`:

```yaml
contract: "2"
```

La versión 2 nombra todas las claves en inglés. Un repositorio escrito aún para la versión 1 (`plataforma: "1"`, las mismas claves en español) se sigue leyendo y publicando, con un aviso en su portada de que su contrato está superado; la skill de escritura `colofon-documentation` da el nombre nuevo de cada clave. Actualizar la plataforma no obliga a tocar el contenido. Un repositorio que declara una versión que la plataforma no conoce se marca como inválido al sincronizar, y la plataforma sigue sirviendo su última versión válida.
