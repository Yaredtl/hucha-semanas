# Hucha de Semanas

App web (PWA) para apuntar gastos e ingresos y seguir un reto de ahorro de 20 semanas. Funciona sin conexión una vez abierta y se puede instalar en el móvil como si fuera una app.

**Abrir:** https://yaredtl.github.io/hucha-semanas/

## Instalarla en el móvil

- **iPhone / iPad (Safari):** abre el enlace, pulsa el botón *Compartir* y elige **Añadir a pantalla de inicio**.
- **Android (Chrome):** abre el enlace, menú ⋮ y **Añadir a pantalla de inicio** (o **Instalar aplicación**).

Cuando haya una versión nueva aparecerá un aviso con el botón **Actualizar**.

## Tus datos

Los datos se guardan **solo en tu dispositivo** (almacenamiento local del navegador). No hay servidor, cuenta ni sincronización: nadie más los ve, pero si borras los datos del navegador o cambias de móvil se pierden. Por eso conviene hacer copias.

### Copias de seguridad (JSON)

En la pestaña **Resumen → Exportar y copia de seguridad**:

- **Exportar JSON** descarga (o comparte) un archivo con todos tus datos. Guárdalo en un sitio seguro (nube, correo, ordenador).
- **Importar JSON** restaura una copia. **Sustituye** todo lo que hay ahora, así que exporta antes si tienes algo que no quieras perder.

También se puede exportar a Excel o CSV para consultar los datos, pero esos formatos no sirven para restaurar.

## Desarrollo local

Requisitos: Node 24.

```bash
npm ci            # instalar dependencias
npm run dev       # servidor de desarrollo: http://localhost:5173/hucha-semanas/
npm test          # tests (Vitest)
npm run build     # build de producción en dist/
npm run preview   # sirve dist/ en http://localhost:4173/hucha-semanas/
```

El service worker y la Content-Security-Policy solo se activan en el build (`build` + `preview`).

Cada push a `main` se publica automáticamente en GitHub Pages (`.github/workflows/deploy.yml`). En el repositorio, *Settings → Pages → Source* debe estar en **GitHub Actions**.
