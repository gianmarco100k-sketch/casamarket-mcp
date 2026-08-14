import os
import sys
import asyncio
import json
import re
import glob
import pandas as pd
from playwright.async_api import async_playwright

# ---------------------------------------------------------------------------
# CONFIGURACIÓN
# ---------------------------------------------------------------------------
PROJECT_DIR = "/Users/gianmarco/code/casamarket-mcp"
SCRATCH_DIR = "/Users/gianmarco/.gemini/antigravity/brain/d9e47c31-fb52-43cb-939f-943f80988c9a/scratch"
SESSION_DATA_DIR = os.path.join(PROJECT_DIR, "session_data")

os.makedirs(SCRATCH_DIR, exist_ok=True)

# 1. LOCALIZAR EL ARCHIVO EXCEL DE FORMA FLEXIBLE
def find_excel_file():
    patterns = ["NUEVOS JUGUETES.xlsx", "NUEVOS JUGUETES.xls", "NUEVOS JUGUETES.csv", "Nuevos Juguetes.xlsx", "Nuevos Juguetes.xls", "Nuevos Juguetes.csv"]
    for pattern in patterns:
        path = os.path.join(PROJECT_DIR, pattern)
        if os.path.exists(path):
            return path
            
    # Búsqueda por glob flexible
    files = glob.glob(os.path.join(PROJECT_DIR, "*NUEVOS*JUGUETES*.*")) + glob.glob(os.path.join(PROJECT_DIR, "*Nuevos*Juguetes*.*"))
    # Filtrar temporales
    files = [f for f in files if not os.path.basename(f).startswith("~$")]
    if files:
        return files[0]
    return None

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
async def wait_for_product_load(page, timeout_sec=25) -> bool:
    start_time = asyncio.get_event_loop().time()
    
    while asyncio.get_event_loop().time() - start_time < timeout_sec:
        main_el = await page.query_selector('[data-module="MainImage"]')
        if not main_el:
            main_el = await page.query_selector('.main-image')
        if not main_el:
            main_el = await page.query_selector('video')
        if not main_el:
            main_el = await page.query_selector('.gallery-info')
            
        if main_el:
            return True
            
        title = (await page.title()).lower()
        content = await page.content()
        url = page.url.lower()
        
        # Detectar enlaces rotos o error 404
        if "404" in title or "error" in title or "not found" in title or "no longer available" in content.lower():
            print("\n  ❌ Enlace roto o producto no disponible en Alibaba.")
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
            
        await asyncio.sleep(2)
        
    print("\n⌛ Tiempo de espera agotado.")
    return False

# ---------------------------------------------------------------------------
# EXTRAER CARACTERÍSTICAS TÉCNICAS (TABLA ORIGINAL)
# ---------------------------------------------------------------------------
async def extract_technical_table(page) -> dict:
    attributes = {}
    try:
        # Extraer de window.detailData o similares
        attrs = await page.evaluate("""() => {
            try {
                const data = window.detailData || window.__detailData__ || window.detailGallery;
                if (data && data.globalData && data.globalData.productAttributes) {
                    return data.globalData.productAttributes; 
                }
                for (let key in window) {
                    if (window[key] && typeof window[key] === 'object') {
                        if (window[key].productAttributes) return window[key].productAttributes;
                        if (window[key].attributes && Array.isArray(window[key].attributes)) return window[key].attributes;
                    }
                }
            } catch (e) {}
            return null;
        }""")
        if attrs:
            if isinstance(attrs, list):
                for item in attrs:
                    if isinstance(item, dict):
                        name = item.get("name") or item.get("label") or item.get("key")
                        value = item.get("value") or item.get("val")
                        if name and value:
                            attributes[str(name).strip()] = str(value).strip()
            elif isinstance(attrs, dict):
                for k, v in attrs.items():
                    attributes[str(k).strip()] = str(v).strip()
    except Exception:
        pass

    # Fallback/merge con selectores del DOM
    try:
        dom_attrs = await page.evaluate("""() => {
            const results = {};
            
            // 1. Buscar mediante celdas de fondo gris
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
            
            // 2. Buscar mediante filas de cuadrícula genéricas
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
            
            // 3. Fallback: selectores tradicionales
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
            
            const tables = document.querySelectorAll('table.product-attribute-table, table.attributes-table, table.spec-table');
            tables.forEach(table => {
                const rows = table.querySelectorAll('tr');
                rows.forEach(row => {
                    const cells = row.querySelectorAll('td, th');
                    if (cells.length >= 2) {
                        const k = cells[0].innerText.trim().replace(/:$/, '');
                        const v = cells[1].innerText.trim();
                        if (k && v) results[k] = v;
                    }
                });
            });
            return results;
        }""")
        if dom_attrs:
            for k, v in dom_attrs.items():
                if k not in attributes:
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
    excel_path = find_excel_file()
    if not excel_path:
        print("❌ Error: No se encontró el archivo Excel 'NUEVOS JUGUETES' en el directorio.")
        sys.exit(1)
        
    print(f"📄 Archivo Excel encontrado: '{os.path.basename(excel_path)}'")
    
    # Cargar Excel crudo
    df_raw = pd.read_excel(excel_path, header=None)
    
    products = []
    # Escanear el archivo desde la fila 6 (índice 5)
    for idx in range(5, len(df_raw)):
        row = df_raw.iloc[idx]
        c1 = str(row[1]).strip() if pd.notna(row[1]) else ""
        c2 = str(row[2]).strip() if pd.notna(row[2]) else ""
        link = str(row[12]).strip() if pd.notna(row[12]) else ""
        
        if is_valid_url(link):
            # Combinar códigos de forma plana
            p1 = c1.replace('/', '').replace('\\', '').strip()
            p2 = c2.replace('/', '').replace('\\', '').strip()
            
            if not p1 and not p2:
                code = f"SIN_CODIGO_FILA_{idx + 1}"
            else:
                code = "-".join(p for p in [p1, p2] if p)
                
            code = re.sub(r'[\\/*?:"<>|]', '_', code).strip()
            
            products.append({
                "row_idx": idx + 1,
                "c1": c1,
                "c2": c2,
                "code": code,
                "url": link
            })
            
    print(f"📊 Total de enlaces de Alibaba válidos detectados en el Excel: {len(products)}")
    if not products:
        print("⚠️ No se encontraron productos coincidentes en el Excel.")
        return

    # Iniciar Playwright
    async with async_playwright() as p:
        print("🌐 Iniciando Chromium...")
        browser_context = await p.chromium.launch_persistent_context(
            user_data_dir=SESSION_DATA_DIR,
            headless=False,
            viewport={"width": 1280, "height": 800},
            user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            args=["--disable-blink-features=AutomationControlled"]
        )
        page = await browser_context.new_page()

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

            if not url or not is_valid_url(url):
                print(f"  ❌ Error: Enlace no válido o vacío para {code}.")
                raw_data = {
                    "code": code,
                    "c1": prod["c1"],
                    "c2": prod["c2"],
                    "url": url,
                    "status": "Enlace no encontrado",
                    "error": "El enlace en el Excel está vacío o no es un enlace válido de Alibaba."
                }
                with open(raw_path, "w", encoding="utf-8") as f:
                    json.dump(raw_data, f, ensure_ascii=False, indent=4)
                continue

            try:
                print(f"  🌐 Navegando a la página...")
                await page.goto(url, wait_until="domcontentloaded", timeout=20000)
                await asyncio.sleep(2)
                
                loaded = await wait_for_product_load(page)
                if not loaded:
                    title = await page.title()
                    status_text = "Error de carga"
                    if "404" in title.lower() or "error" in title.lower():
                        status_text = "Error de carga (404/Inexistente)"
                        
                    raw_data = {
                        "code": code,
                        "c1": prod["c1"],
                        "c2": prod["c2"],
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
                    "c1": prod["c1"],
                    "c2": prod["c2"],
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
                    "c1": prod["c1"],
                    "c2": prod["c2"],
                    "url": url,
                    "status": "Error de carga",
                    "error": str(e)
                }
                with open(raw_path, "w", encoding="utf-8") as f:
                    json.dump(raw_data, f, ensure_ascii=False, indent=4)

        await browser_context.close()

if __name__ == "__main__":
    asyncio.run(main())
