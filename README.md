# Estampida Rino (Rhino Stampede) — Proyecto Web + Android (Capacitor)

Proyecto listo para ejecutar en PC, compilar a web y generar el **APK de Android** tanto en la nube (sin instalar Android Studio) como localmente en Android Studio.

---

## Opción 1: Obtener el `.apk` gratis en la nube (sin instalar Android Studio)

1. Crea un repositorio nuevo en **GitHub** (puede ser privado o público).
2. Sube el contenido de esta carpeta al repositorio (por ejemplo con GitHub Desktop o con Git: `git init`, `git add .`, `git commit -m "Initial commit"`, `git push`).
3. En GitHub, entra a la pestaña **Actions** → **Build Android APK**.
4. Espera ~3 minutos a que termine el flujo (o haz clic en **Run workflow**).
5. Al finalizar, entra a la ejecución completada y descarga el archivo **`Estampida-Rino-Android-APK`** en la sección **Artifacts**.
6. Descomprime el archivo en tu celular Android y toca `app-debug.apk` para instalarlo *(activa "Instalar apps desconocidas" si Android lo pide)*.

---

## Opción 2: Compilar el `.apk` o `.aab` (Google Play) localmente en Android Studio

1. Instala **Android Studio** (incluye Java y Android SDK).
2. Abre la carpeta `android/` directamente desde Android Studio (**File → Open → selecciona la carpeta `android`**).
3. Espera a que termine la sincronización de Gradle.
4. Ve a **Build → Build Bundle(s) / APK(s) → Build APK(s)** para probar en tu celular, o **Build → Generate Signed App Bundle / APK** para subirlo a Google Play.

> Si editas el código dentro de `src/`, antes de recompilar en Android Studio ejecuta:
> ```bash
> npm install
> npm run cap:sync
> ```

---

## Opción 3: Probar y editar en tu PC

```bash
npm install
npm run dev
```

Abre el enlace local que muestra Vite (normalmente `http://localhost:5173`).

---

## Notas importantes antes de publicar comercialmente

- **Música de fondo:** En `src/constants.ts` la pista `backgroundMusicUrl` apunta a una URL de la biblioteca de Google Playground (`storage.googleapis.com/assets-gen-playground/...`). Si publicas en Google Play o portales web, reemplázala por un archivo `.mp3` propio libre de derechos dentro de `public/` (por ejemplo `public/music.mp3` y `backgroundMusicUrl: './music.mp3'`).
- **ID de la app:** Puedes cambiar `appId` (`com.richard.rhinostampede`) y `appName` (`Estampida Rino`) en `capacitor.config.ts` antes de publicar en Google Play.
