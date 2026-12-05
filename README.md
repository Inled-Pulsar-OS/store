# Pulsar Store

Tienda oficial de **Pulsar OS**: aplicaciones, extensiones de GNOME Shell y
skills/plugins de Sayri. Dos superficies, un solo catálogo:

- **AppInstall / `pkm`** — el cliente nativo (Libadwaita y la nueva interfaz
  PulsarUI con `pkm store`).
- **store-os.inled.es** — la web editorial de la tienda.

El catálogo es un **repo estático** que sigue el
[Pulsar Repo Format v1](https://github.com/InledGroup/appinstall/blob/main/docs/PULSAR_REPO_SPEC.md).
No hay API ni base de datos: `index.json` y los archivos que enlaza.

## Catálogo

| Archivo | Para qué |
| --- | --- |
| `packages/<id>/package.json` | **Fuente de verdad.** Manifiesto de cada paquete. |
| `index.json` | Catálogo v1 generado (AppInstall, `pkm`, web). |
| `schema/index.json` | Catálogo plano heredado, para clientes antiguos. |
| `CATALOG.md` | Índice legible generado. |

`index.json` y `CATALOG.md` **no se editan a mano**:

```bash
npm run build      # regenera catálogo y dist/
npm run validate   # falla si el catálogo no está actualizado
```

Cada asset lleva `size` y `sha256`; los clientes abortan la instalación si no
coinciden. Una versión publicada no se puede sobrescribir: cambia el `sha256`
de un asset ya publicado y el build falla. Para actualizar, sube la versión.

## Publicar una app (pull request)

1. Haz fork y crea una rama.
2. Añade `packages/<id>/package.json` y los archivos junto a él:

   ```json
   {
     "id": "com.ejemplo.App",
     "name": "Mi app",
     "summary": "Una línea de qué hace.",
     "type": "deb",
     "developer": "Tu nombre",
     "releases": [{
       "version": "1.0.0",
       "date": "2026-12-05",
       "notes": "Primera versión.",
       "assets": [{"file": "mi-app.deb", "format": "deb", "arch": "x86_64"}]
     }]
   }
   ```

   También se aceptan assets externos (`"url"` + `"sha256"` + `"size"`) y
   paquetes `flatpak` con `metadata.flatpakref_url`.
3. Ejecuta `npm run build` y haz commit de `index.json`, `schema/index.json` y
   `CATALOG.md`.
4. Abre el PR. GitHub Actions:
   - ejecuta `validate-pr.yml` (`node scripts/build-index.mjs --check`):
     manifiestos, checksums e inmutabilidad de versiones;
   - `submission-review.yml` etiqueta el PR (`submission`, `needs-review`) y
     comenta los siguientes pasos. Este workflow **no ejecuta código del PR**.
5. Al fusionar, `publish.yml` reconstruye el catálogo, despliega en Cloudflare
   Pages y los clientes lo ven al refrescar la fuente.

No se necesita ningún secreto para enviar una propuesta: los PRs de forks se
validan con un token de solo lectura y ningún workflow ejecuta su código con
permisos de escritura.

## Añadir un repo de terceros

Cualquiera puede publicar su propio repo estático (mira
[`InledGroup/pulsar-repo-template`](https://github.com/InledGroup/pulsar-repo-template))
y los usuarios lo añaden con:

```bash
pkm repo add https://usuario.github.io/mi-repo/index.json "Mi repo"
pkm repo refresh
```

O desde AppInstall → **Fuentes → Añadir fuente**.

## Desarrollo local

```bash
npm install          # solo para el pipeline de auditoría (scripts/audit.js)
npm run build        # index.json + dist/
python3 -m http.server 8080 --directory dist
```

Abre `http://localhost:8080`. La web lee `index.json` y, si no existe, cae a
`schema/index.json`.

## Estructura

```
packages/            manifiestos + payloads
assets/icons/        iconos heredados
web/                 index.html, style.css, app.js
scripts/
  build-index.mjs    valida manifiestos y genera los índices
  build-site.mjs     ensambla dist/
  audit.js           auditoría IA/VirusTotal (manual o admin)
schema/              catálogo heredado + JSON Schema
.github/workflows/   validate-pr, submission-review, publish, admin-delete
```

## Seguridad

- Los repos son no confiables: AppInstall solo ejecuta acciones fijas por tipo
  de paquete y nunca comandos del repo.
- Todo payload se descarga a un temporal, se verifica con SHA-256 y solo
  entonces se instala.
- Las URLs externas deben ser HTTPS y traer checksum en el manifiesto.
- El catálogo heredado se mantiene solo por compatibilidad; no acepta checksums,
  así que los clientes nuevos usan siempre `index.json`.
