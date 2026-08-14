import os
import sys
import asyncio
import json
import re
import pandas as pd
from playwright.async_api import async_playwright

# ---------------------------------------------------------------------------
# CONFIGURACIÓN
# ---------------------------------------------------------------------------
PROJECT_DIR = "/Users/gianmarco/code/casamarket-mcp"
SCRATCH_DIR = "/Users/gianmarco/.gemini/antigravity/brain/d9e47c31-fb52-43cb-939f-943f80988c9a/scratch/juguetes_electronicos"
SESSION_DATA_DIR = os.path.join(PROJECT_DIR, "session_data")
EXCEL_PATH = os.path.join(PROJECT_DIR, "JUGUETES ELECTRONICOS para shopify.xlsx")

os.makedirs(SCRATCH_DIR, exist_ok=True)

# ---------------------------------------------------------------------------
# VERIFICACIÓN DE URL
# ---------------------------------------------------------------------------
def is_valid_url(url: str) -> bool:
    if not url or not isinstance(url, str):
        return False
    url = url.strip().lower()
    if not (url.startswith("http://") or url.startswith("https://")):
        return False
    return "alibaba.com" in url or "aliexpress.com" in url

# ---------------------------------------------------------------------------
# CAPTCHA / ESPERA DE CARGA
# ---------------------------------------------------------------------------
async def wait_for_product_load(page, timeout_sec=12) -> bool:
    start_time = asyncio.get_event_loop().time()
    
    while asyncio.get_event_loop().time() - start_time < timeout_sec:
        # En modo sin imágenes, es mucho más rápido y solo necesitamos el texto
        main_el = await page.query_selector('[data-module="MainImage"]')
        if not main_el:
            main_el = await page.query_selector('.main-image')
        if not main_el:
            main_el = await page.query_selector('.gallery-info')
        if not main_el:
            main_el = await page.query_selector('.id-grid-cols-\\[2fr_3fr\\]')
            
        if main_el:
            return True
            
        title = (await page.title()).lower()
        content = await page.content()
        url = page.url.lower()
        
        # Enlaces rotos
        if "404" in title or "error" in title or "not found" in title or "no longer available" in content.lower():
            return False
            
        is_blocked = (
            "captcha" in title or
            "interception" in title or
            "verification" in title or
            "security check" in title or
            "baxia-dialog" in content or
            "slide to verify" in content.lower() or
            "punish" in url
        )
        
        if is_blocked:
            sys.stdout.write("\r⚠️  [CAPTCHA] ¡Resuelve la verificación en el navegador para continuar!")
            sys.stdout.flush()
        else:
            sys.stdout.write("\r⏳ Esperando carga de la página...")
            sys.stdout.flush()
            
        await asyncio.sleep(1)
        
    return False

# ---------------------------------------------------------------------------
# EXTRAER CARACTERÍSTICAS TÉCNICAS (TABLA ORIGINAL)
# ---------------------------------------------------------------------------
async def extract_technical_table(page) -> dict:
    attributes = {}
    try:
        # 1. Buscar mediante celdas de fondo gris (estilo Tailwind custom de Alibaba)
        dom_attrs = await page.evaluate("""() => {
            const results = {};
            
            // Caso A: Celdas con fondo gris de Alibaba
            const nameCells = document.querySelectorAll('div[class*="id-bg-[#f8f8f8]"], div.id-bg-\\\\[\\\\#f8f8f8\\\\]');
            nameCells.forEach(nameCell => {
                const parent = nameCell.parentElement;
                if (parent) {
                    const children = Array.from(parent.children);
                    const nameIdx = children.indexOf(nameCell);
                    if (nameIdx !== -1 && nameIdx < children.length - 1) {
                        const valueCell = children[nameIdx + 1];
                        const k = nameCell.innerText.trim().replace(/:$/, '');
                        const v = valueCell.innerText.trim();
                        if (k && v) {
                            results[k] = v;
                        }
                    }
                }
            });
            
            // Caso B: Filas de cuadrícula genéricas con dos columnas
            const gridRows = document.querySelectorAll('[class*="id-grid-cols-"]');
            gridRows.forEach(row => {
                const children = Array.from(row.children);
                if (children.length === 2) {
                    const k = children[0].innerText.trim().replace(/:$/, '');
                    const v = children[1].innerText.trim();
                    if (k && v && k.length < 50 && v.length < 500) {
                        results[k] = v;
                    }
                }
            });
            
            // Caso C: Selectores tradicionales
            const items = document.querySelectorAll(
                '.attribute-item, .do-entry-item, .attr-item, .product-attribute-item, .specification-item, .do-entry-list > div'
            );
            items.forEach(item => {
                const keyEl = item.querySelector('.attribute-name, .attr-name, .label, .do-entry-item-key, .name, dt');
                const valEl = item.querySelector('.attribute-value, .attr-value, .value, .do-entry-item-val, .val, dd');
                if (keyEl && valEl) {
                    const k = keyEl.innerText.trim().replace(/:$/, '');
                    const v = valEl.innerText.trim();
                    if (k && v) results[k] = v;
                }
            });
            
            return results;
        }""")
        if dom_attrs:
            for k, v in dom_attrs.items():
                attributes[k] = v
    except Exception:
        pass
        
    return attributes

# ---------------------------------------------------------------------------
# EXTRAER DESCRIPCIÓN ORIGINAL DE TEXTO
# ---------------------------------------------------------------------------
async def extract_original_description(page) -> str:
    desc_selectors = [
        ".product-description", ".product-detail", ".description-content", 
        "#product-description", ".detail-desc-content", ".product-detail-desc"
    ]
    for sel in desc_selectors:
        el = await page.query_selector(sel)
        if el:
            txt = await el.inner_text()
            if txt and len(txt.strip()) > 50:
                return txt.strip()
                
    try:
        p_texts = await page.evaluate("""() => {
            const paragraphs = Array.from(document.querySelectorAll('p, span.description-text'));
            return paragraphs
                .map(p => p.innerText.trim())
                .filter(t => t.length > 30 && !t.includes('cookies') && !t.includes('copyright') && !t.includes('privacy'))
                .slice(0, 5)
                .join('\\n');
        }""")
        if p_texts:
            return p_texts
    except Exception:
        pass
        
    return ""

# ---------------------------------------------------------------------------
# MAIN PROCESS
# ---------------------------------------------------------------------------
async def main():
    if not os.path.exists(EXCEL_PATH):
        print(f"❌ Error: No se encontró el archivo Excel en {EXCEL_PATH}")
        sys.exit(1)
        
    print(f"📄 Cargando Excel: '{os.path.basename(EXCEL_PATH)}'...")
    df_raw = pd.read_excel(EXCEL_PATH, header=None)
    
    products = []
    # Escanear el archivo desde la fila 5 (índice 5)
    for idx in range(5, len(df_raw)):
        row = df_raw.iloc[idx]
        code = str(row[1]).strip() if pd.notna(row[1]) else ""
        link = str(row[11]).strip() if pd.notna(row[11]) else ""
        
        if is_valid_url(link):
            # Sanitizar nombre del código
            code = re.sub(r'[\\/*?:"<>|]', '_', code).strip()
            if not code:
                code = f"FILA_{idx + 1}"
                
            products.append({
                "row_idx": idx + 1,
                "code": code,
                "url": link
            })
            
    print(f"📊 Total de enlaces de Alibaba válidos detectados: {len(products)}")
    if not products:
        print("⚠️ No hay enlaces válidos para procesar.")
        return

    # Iniciar Playwright
    async with async_playwright() as p:
        print("🌐 Iniciando Chromium (Modo optimizado con bloqueo multimedia)...")
        browser_context = await p.chromium.launch_persistent_context(
            user_data_dir=SESSION_DATA_DIR,
            headless=False,
            viewport={"width": 1280, "height": 800},
            user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            args=["--disable-blink-features=AutomationControlled"]
        )
        page = await browser_context.new_page()

        # Configurar interceptor para bloquear imágenes, fuentes y videos
        async def block_assets(route):
            if route.request.resource_type in ["image", "media", "font"]:
                await route.abort()
            else:
                await route.continue_()
                
        await page.route("**/*", block_assets)

        for idx, prod in enumerate(products, 1):
            code = prod["code"]
            url = prod["url"]
            print(f"\n----------------------------------------------------------")
            print(f"PRODUCTO {idx}/{len(products)} - Fila {prod['row_idx']}: [{code}]...")
            print(f"----------------------------------------------------------")
            
            # Verificar si ya existe el raw de este producto
            raw_path = os.path.join(SCRATCH_DIR, f"{code}_raw.json")
            if os.path.exists(raw_path):
                try:
                    with open(raw_path, "r", encoding="utf-8") as f:
                        saved = json.load(f)
                        if saved.get("status") == "Cargado" and len(saved.get("attributes_original", {})) > 0:
                            print(f"⏩ [OMITIDO] Datos raw ya descargados para {code}.")
                            continue
                except Exception:
                    pass

            try:
                print(f"  🌐 Navegando a la página...")
                await page.goto(url, wait_until="domcontentloaded", timeout=12000)
                
                loaded = await wait_for_product_load(page)
                if not loaded:
                    title = await page.title()
                    status_text = "Error de carga"
                    if "404" in title.lower() or "error" in title.lower():
                        status_text = "Error de carga (404/Inexistente)"
                        
                    raw_data = {
                        "code": code,
                        "url": url,
                        "status": status_text,
                        "error": f"La página no cargó correctamente o está bloqueada. Título: {title}"
                    }
                    with open(raw_path, "w", encoding="utf-8") as f:
                        json.dump(raw_data, f, ensure_ascii=False, indent=4)
                    continue

                title_original = await page.title()
                description_original = await extract_original_description(page)
                attributes_original = await extract_technical_table(page)

                raw_data = {
                    "code": code,
                    "url": url,
                    "title_original": title_original,
                    "description_original": description_original,
                    "attributes_original": attributes_original,
                    "status": "Cargado",
                    "error": ""
                }
                
                with open(raw_path, "w", encoding="utf-8") as f:
                    json.dump(raw_data, f, ensure_ascii=False, indent=4)
                    
                print(f"  ✅ Datos raw guardados para {code}. Atributos: {len(attributes_original)}")

            except Exception as e:
                print(f"  ❌ Error procesando {code}: {e}")
                raw_data = {
                    "code": code,
                    "url": url,
                    "status": "Error de carga",
                    "error": str(e)
                }
                with open(raw_path, "w", encoding="utf-8") as f:
                    json.dump(raw_data, f, ensure_ascii=False, indent=4)

        await browser_context.close()

if __name__ == "__main__":
    asyncio.run(main())
