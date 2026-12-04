# TODO

Lista de trabajo pendiente. El porqué de cada pieza está en
[`VISION.md`](VISION.md).

## Pendiente

### Ordenar los repositorios

- [ ] Campo `position` en `contentRepository`. Requiere migración.
- [ ] Reordenar desde `/admin/content`.
- [ ] Usar ese orden en el selector de repositorios, la portada "Todos" y
      `llms.txt`.

### Búsqueda y Markdown (de la primera prueba del MCP)

- [ ] Ranking: un prefijo corto ("tip") pesa más por el campo (título,
      encabezado) que la palabra exacta en el cuerpo. La spec ya dice que la
      palabra exacta pesa más; revisar el reparto de pesos. Afecta también
      al Ctrl+K.
- [ ] Extractos de tablas: las celdas salen unidas con espacios, cabecera
      incluida. Aplanarlas como `columna: valor`, como ya salen los
      atributos de los componentes.
- [ ] Markdown (`llm.txt`, "Copiar en Markdown" y `read`):
  - [ ] El Callout pierde su tipo; valorar `> [!TIP]` en vez de la cita
        con el título en negrita (hoy es una decisión a propósito).
  - [ ] Listas de objetos dentro de una celda: se separan con `, ` y no se
        ve dónde acaba cada objeto.
  - [ ] El título de grupo de `<Entities group>` sale como párrafo suelto;
        debería ser un encabezado o ir en negrita.

### Documentación en una subcarpeta

- [ ] Sincronizar solo cuando cambie algo dentro de la carpeta del contenido
      (comparar el árbol de la subcarpeta en vez del commit), para no
      reconstruir con cada commit de código.
- Mirar si compensa un sparse checkout para no clonar el proyecto entero.

### Organizaciones

- [ ] Equipos en la web (hoy solo por la API).

### Actuar sin ver secretos

- [ ] Login previo: pedir un token con la contraseña, cachearlo e inyectarlo.
- [ ] `generar_secreto`: crear un secreto del que la IA solo conozca el nombre.
- [ ] Filtrar la respuesta en el servidor (jq).
- [ ] Redactar los secretos de terceros que devuelva un servicio.

### Más adelante

- [ ] Importadores: rellenar el catálogo desde las APIs sin pasar por el modelo.
- [ ] Diagramas derivados de las relaciones del catálogo.
- [ ] Conectores de bases de datos en solo lectura.

## Hecho

- [x] Organizaciones en la web: alta, miembros e invitaciones, en
      `/me/organizations`.
- [x] Repositorios de usuario, compartidos con organizaciones y filtrados en el
      lector, la búsqueda, `llms.txt` y el MCP.
- [x] API keys limitadas por organizaciones, recursos personales y permisos (en
      vez de elegir repositorios uno a uno).
- [x] Skills servidas por el sitio.
- [x] MCP: leer, buscar, entidades, skills y editar con un commit.
- [x] Documentación en una subcarpeta del repositorio.
- [x] Tablas de `<Entities>` interactivas y últimas declaraciones válidas cuando
      un commit rompe el contenido.
- [x] Sincronización al hacer push en los repositorios alojados.
- [x] Secretos, APIs, SSH, servidores MCP alojados y avisos.
