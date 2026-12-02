# Calculadora de cesiones para LALIGA Fantasy DAZN

Guía completa del proyecto: qué hace la calculadora, cómo está construida, cómo publicarla en GitHub Pages, cómo posicionarla en buscadores y qué esperar de la publicidad.

- Repositorio: https://github.com/gustavog6/calculadora_cesiones_fantasy
- Dirección prevista: https://gustavog6.github.io/calculadora_cesiones_fantasy/

---

## 1. Qué hace

Calcula cuánto dinero debes desembolsar para recuperar un jugador que le transferiste a un socio por más de lo que costaba. Todo se calcula en el navegador, sin servidor, sin registro y sin recopilar datos.

La página incluye campos editables que recalculan al instante, un resultado destacado (el desembolso total), un desglose con tus valores sustituidos en cada fórmula, una explicación en lenguaje sencillo, un botón para copiar resultados y fórmulas, un botón para restaurar el ejemplo y los casos de comprobación.

### Variables

| Símbolo | Significado |
|---|---|
| Pi | Precio inicial del jugador |
| Pv | Precio acordado en la transferencia inicial |
| E | Dinero adicional recibido |
| g | Incremento diario estimado |
| d | Duración de la cesión, en días |
| ΔP | Incremento acumulado del valor del jugador |
| Pf | Precio del jugador al recuperarlo |
| C | Compensación adicional que aportas |
| T | Desembolso total |

### Fórmulas

```
E  = Pv − Pi
ΔP = g × d                    (sin precio real: estimación)
ΔP = máx(0, Pf_real − Pi)     (con precio real: tiene prioridad)
Pf = Pi + ΔP                  (sin precio real)
C  = máx(0, E − ΔP)           (nunca es negativa)
T  = Pf + C
```

Ejemplo de referencia: Pi = 20.000.000 €, Pv = 25.000.000 €, g = 400.000 €, d = 5.

```
E  = 25.000.000 − 20.000.000        = 5.000.000 €
ΔP = 400.000 × 5                    = 2.000.000 €
Pf = 20.000.000 + 2.000.000         = 22.000.000 €
C  = máx(0, 5.000.000 − 2.000.000)  = 3.000.000 €
T  = 22.000.000 + 3.000.000         = 25.000.000 €
```

El precio del jugador y la compensación son conceptos distintos. La compensación se suma al precio de mercado y nunca sirve para pagar menos que ese precio.

---

## 2. Casos de prueba

Verificados ejecutando la misma lógica que usa la página.

| Caso | Compensación | Total |
|---|---|---|
| 1. Subida de 2 M (menor que el dinero adicional) | 3.000.000 € | 25.000.000 € |
| 2. Subida de 5 M (igual) | 0 € | 25.000.000 € |
| 3. Subida de 6 M (mayor) | 0 € | 26.000.000 € |
| 4. Precio real de 23 M, distinto de la estimación | 2.000.000 € | 25.000.000 € |
| 5. El jugador baja a 19 M | 5.000.000 € | 24.000.000 € |
| 6. Datos inválidos (negativos, vacíos, Pv < Pi, días negativos) | se rechazan | no calcula |

En el caso 4, una vez que escribes el precio real, la estimación diaria deja de influir en el cálculo. En el caso 5 se muestra un aviso de bajada de precio y la subida reconocida es cero.

---

## 3. Limitaciones del modelo

- El incremento diario y el precio final estimado son supuestos tuyos, no una garantía.
- El modelo aplica la regla de compensación acordada entre socios. No verifica el reglamento de la plataforma ni confirma que la operación esté permitida.
- Cualquier pago adicional debe poder ejecutarse con un mecanismo que permita tu liga.
- Si el jugador baja de precio, solo se reconoce una subida de cero.

---

## 4. Archivos del proyecto

| Archivo | Para qué sirve |
|---|---|
| `fuente.html` | Fuente única de la página (HTML, CSS y JavaScript puros) |
| `construir_seo.py` | Genera la carpeta `sitio/` lista para publicar, con SEO técnico |
| `prueba.js` | Ejecuta los casos de prueba contra la lógica real de la página |
| `og.html` | Plantilla de la imagen que se muestra al compartir el enlace |
| `sitio.zip` | Carpeta publicable con tu dirección ya escrita |

Contenido de `sitio/`:

- `index.html`: la página con SEO, preguntas frecuentes y datos estructurados
- `sitemap.xml`
- `favicon.svg`
- `og-image.png`

No incluye `robots.txt` a propósito (ver sección 6).

### Regenerar el sitio

```bash
python3 construir_seo.py https://gustavog6.github.io/calculadora_cesiones_fantasy
rm sitio/robots.txt
node prueba.js
```

Si cambias tu usuario o el nombre del repositorio, repite este paso, porque la dirección queda escrita dentro de los archivos.

---

## 5. Publicar en GitHub Pages desde la terminal

1. Descomprime `sitio.zip` en una carpeta nueva. Debe contener `index.html`, `sitemap.xml`, `favicon.svg` y `og-image.png`.

2. Desde dentro de esa carpeta, sube los archivos:

   ```bash
   git init -b main
   git add .
   git commit -m "Calculadora de cesiones"
   git remote add origin https://github.com/gustavog6/calculadora_cesiones_fantasy.git
   git push -u origin main
   ```

   Si el repositorio ya tiene archivos (un README, por ejemplo) y el `push` falla, usa `git pull origin main --allow-unrelated-histories` antes del `push`. Si no te importa lo que hay allí, usa `git push -u origin main --force`.

3. Activa Pages desde la web, sin necesidad de `gh`:
   - Abre https://github.com/gustavog6/calculadora_cesiones_fantasy/settings/pages
   - En **Source**, elige **Deploy from a branch**.
   - En **Branch**, selecciona `main` y `/ (root)`, y pulsa **Save**.

   Esto requiere haber hecho el `push` antes: con el repositorio vacío no deja elegir la rama `main`.

4. Espera uno o dos minutos y abre https://gustavog6.github.io/calculadora_cesiones_fantasy/. Comprueba que se ve la calculadora y que el ejemplo da 25.000.000 €.

### Alternativa con `gh`

Si quieres activar Pages por comando, instala y autentica la CLI de GitHub (en Fedora):

```bash
sudo dnf install gh
gh auth login
gh api -X POST repos/gustavog6/calculadora_cesiones_fantasy/pages -f "source[branch]=main" -f "source[path]=/"
```

### Actualizar la página más adelante

Regenera la carpeta (sección 4), cópiala sobre el repositorio y haz `git add . && git commit -m "Actualización" && git push`. GitHub Pages republica solo.

---

## 6. SEO y buscadores

### Qué incluye la página

- Título (65 caracteres) y descripción (156 caracteres) pensados para la búsqueda «calculadora de cesiones LALIGA Fantasy».
- Etiqueta canonical, etiquetas Open Graph y Twitter con imagen de vista previa, y datos estructurados de tipo aplicación web gratuita.
- Etiqueta `robots` con `index, follow`.
- Una sección de preguntas frecuentes con texto visible, porque Google necesita texto para entender de qué trata la página.
- Un aviso de que no tienes afiliación con LALIGA ni DAZN, que además te protege al usar sus marcas en el título.

### Sobre el robots.txt

Con la dirección `usuario.github.io/nombre-repo/`, el `robots.txt` quedaría en `/nombre-repo/robots.txt` y Google lo ignora, porque solo lo busca en la raíz del dominio. No afecta a que te encuentren: sin un `robots.txt` válido, Google asume que puede rastrear todo, y la página ya lleva `index, follow`. Lo único que se pierde es la línea que indica dónde está el sitemap, y eso se resuelve enviándolo a mano en Search Console.

Para que el `robots.txt` funcione, necesitas un dominio propio o llamar al repositorio `gustavog6.github.io`.

### Registrar el sitio

**Google Search Console**

1. Elige **Prefijo de URL** y escribe `https://gustavog6.github.io/calculadora_cesiones_fantasy/`.
2. Verifica con el método **Etiqueta HTML**: pega la etiqueta `<meta>` que te den dentro del `<head>` de `index.html`, y luego `git add . && git commit -m "Verificación" && git push`. Después pulsa Verificar.
3. Entra a **Sitemaps** y envía `sitemap.xml`.
4. En **Inspección de URL**, pega la dirección y pulsa **Solicitar indexación**.

**Bing Webmaster Tools**: importa el sitio directamente desde Search Console.

Para saber si ya está indexada, busca `site:gustavog6.github.io/calculadora_cesiones_fantasy` en Google.

### Qué esperar

Puede tardar de unos días a un par de semanas en aparecer. Ocupar los primeros lugares depende de que otros sitios te enlacen y de que haya búsquedas reales. Es un nicho pequeño: pocas búsquedas y poca competencia. Lo más útil es compartir el enlace en grupos de LALIGA Fantasy, foros y redes de la comunidad.

---

## 7. Publicidad e ingresos (siguiente etapa)

### Qué necesitas para Google AdSense

- Dominio propio. Con `github.io` no es viable.
- Política de privacidad.
- Contenido propio suficiente y que cumpla sus políticas. Con una sola calculadora puede que te rechacen por poco contenido. Se arregla con guías escritas, por ejemplo cómo funcionan los precios del Fantasy.
- Aviso de consentimiento de cookies si tu público incluye España o Europa. Google exige uno certificado para anuncios personalizados.

### Cambios en la página al añadir anuncios

El pie actual dice «No hay registro, publicidad ni datos enviados a ningún servidor». Eso dejará de ser cierto, así que hay que actualizarlo junto con la política de privacidad.

### Expectativas

Con este nicho, los ingresos serán bajos, probablemente céntimos o unos pocos euros al mes. No verifiqué qué métodos de cobro admite Google para Venezuela: revísalo en las condiciones de AdSense antes de invertir tiempo.

### Alternativas

Un botón de donaciones (Ko-fi, por ejemplo) o enlaces de afiliado a productos que use tu público suelen rendir más que los anuncios cuando hay poco tráfico.

---

## 8. Pendientes

- [ ] Hacer el `push` y activar Pages.
- [ ] Probar la página en el iPhone.
- [ ] Registrar el sitio en Google Search Console y Bing.
- [ ] Conseguir un dominio propio (necesario para publicidad y para que el `robots.txt` funcione).
- [ ] Añadir política de privacidad, aviso de cookies y espacios para anuncios.
