import os
import sys
import asyncio
import hashlib
import re
import shutil
import logging
import aiohttp
import pandas as pd
from playwright.async_api import async_playwright

# ---------------------------------------------------------------------------
# CONFIGURACIÓN GENERAL
# ---------------------------------------------------------------------------
BASE_DIR = "/Users/gianmarco/code/casamarket-mcp"
BASE_DOWNLOAD_DIR = os.path.join(BASE_DIR, "descargas")
SESSION_DATA_DIR = os.path.join(BASE_DIR, "session_data")
LOGS_DIR = os.path.join(BASE_DIR, "logs")
RESULT_EXCEL = os.path.join(BASE_DIR, "resultado_nuevos_juguetes.xlsx")
EXCEL_PATH = os.path.join(BASE_DIR, "NUEVOS JUGUETES.xlsx")

os.makedirs(BASE_DOWNLOAD_DIR, exist_ok=True)
os.makedirs(SESSION_DATA_DIR, exist_ok=True)
os.makedirs(LOGS_DIR, exist_ok=True)

logging.basicConfig(
    filename=os.path.join(LOGS_DIR, "error_nuevos_juguetes.log"),
    level=logging.ERROR,
    format="%(asctime)s [%(levelname)s] %(message)s"
)

def calculate_bytes_hash(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()

def is_valid_url(url: str) -> bool:
    if not url or not isinstance(url, str):
        return False
    url = url.strip().lower()
    if not (url.startswith("http://") or url.startswith("https://")):
        return False
    return "alibaba.com" in url or "aliexpress.com" in url

async def download_media(session: aiohttp.ClientSession, url: str, is_video: bool = False) -> tuple:
    if not url or not url.startswith("http"):
        return None, None
    try:
        async with session.get(url, timeout=aiohttp.ClientTimeout(total=30)) as resp:
            if resp.status == 200:
                content = await resp.read()
                if is_video and len(content) > 100000:  # Video > 100KB
                    return content, ".mp4"
    except Exception:
        pass
    return None, None

# ---------------------------------------------------------------------------
# TIEMPO DE ESPERA PARA PRODUCTO / CAPTCHA
# ---------------------------------------------------------------------------
async def wait_for_product_load(page, timeout_sec=25) -> bool:
    start_time = asyncio.get_event_loop().time()
    print("  ⏳ Verificando carga del producto...")
    
    while asyncio.get_event_loop().time() - start_time < timeout_sec:
        # Intentar buscar elementos comunes de Alibaba para saber si ya cargó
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
        
        # Detectar enlaces rotos o páginas de error de Alibaba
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
# PROCESAMIENTO DE UN PRODUCTO (SOLO VIDEOS)
# ---------------------------------------------------------------------------
async def process_product(page, http_session, row_idx, c1, c2, url, retries=1):
    # Generar ruta de la carpeta
    if not c1 and not c2:
        folder_path_name = f"SIN_CODIGO_FILA_{row_idx}"
    else:
        folder_path_name = f"{c1}{c2}"
        
    # Sanitizar nombre de carpeta pero mantener la barra / para subdirectorios
    folder_path_name = re.sub(r'[\\*?:"<>|]', '_', folder_path_name)
    folder_path_name = folder_path_name.strip('/')
    parts = [p.strip() for p in folder_path_name.split('/') if p.strip()]
    product_dir = os.path.join(BASE_DOWNLOAD_DIR, *parts)
    
    # Comprobar si ya existe algún video en la carpeta
    if os.path.exists(product_dir):
        existing_files = [f for f in os.listdir(product_dir) if f.endswith(".mp4")]
        if len(existing_files) > 0:
            print(f"⏩ [OMITIDO] Ya tiene videos descargados: {'/'.join(parts)}")
            return {"status": "Ya Existente", "folder": '/'.join(parts), "videos": len(existing_files), "error": ""}

    print(f"\n📦 Procesando Fila {row_idx}: [{' / '.join(filter(None, [c1, c2]))}] (Solo Videos)...")
    os.makedirs(product_dir, exist_ok=True)

    intercepted_videos = set()
    def handle_response(response):
        if ".mp4" in response.url.lower():
            intercepted_videos.add(response.url)
            
    page.on("response", handle_response)

    for attempt in range(1, retries + 1):
        try:
            print(f"  🌐 Navegando a la página...")
            await page.goto(url, wait_until="domcontentloaded", timeout=20000)
            await asyncio.sleep(2)
            
            loaded = await wait_for_product_load(page)
            if not loaded:
                continue

            # Scroll leve para activar la carga de galería/videos
            await page.evaluate("window.scrollTo(0, 300);")
            await asyncio.sleep(1.5)

            # Intentar buscar videos en el DOM
            dom_videos = set()
            v_elements = await page.query_selector_all("video, video source")
            for v_el in v_elements:
                v_src = await v_el.get_attribute("src")
                if v_src and ".mp4" in v_src.lower():
                    if v_src.startswith("//"): 
                        v_src = "https:" + v_src
                    dom_videos.add(v_src)

            # Intentar clickear el botón del reproductor de video para forzar la carga
            try:
                play_btn = await page.query_selector('.video-icon, .play-icon, .detail-video-active')
                if play_btn:
                    print("  clicking video thumbnail/play button to trigger video load...")
                    await play_btn.click()
                    await asyncio.sleep(2)
            except Exception:
                pass

            all_videos = list(dom_videos.union(intercepted_videos))

            hashes_set = set()
            video_count = 0

            print(f"  📥 Descargando videos detectados ({len(all_videos)} en total)...")
            for v_url in all_videos:
                content, ext = await download_media(http_session, v_url, is_video=True)
                if content:
                    c_hash = calculate_bytes_hash(content)
                    if c_hash not in hashes_set:
                        hashes_set.add(c_hash)
                        video_count += 1
                        filename = "video.mp4" if video_count == 1 else f"video_{video_count}.mp4"
                        with open(os.path.join(product_dir, filename), "wb") as f:
                            f.write(content)

            # ELIMINAR CARPETA SI NO TIENE VIDEOS (Evita carpetas vacías según requerimiento)
            if video_count == 0:
                if os.path.exists(product_dir):
                    shutil.rmtree(product_dir)
                print("  ⚠️  [ALERTA] Este producto no contiene videos. Se omitió.")
                return {"status": "Sin Videos", "folder": '/'.join(parts), "videos": 0, "error": "No se encontraron videos"}

            print(f"  ✨ Completado: {video_count} videos descargados en descargas/{'/'.join(parts)}")
            return {
                "status": "Completado",
                "folder": '/'.join(parts),
                "videos": video_count,
                "error": ""
            }

        except Exception as e:
            err_msg = f"Error en intento {attempt}: {str(e)}"
            print(f"  ❌ {err_msg}")
            logging.error(f"Fila {row_idx} - {err_msg}")
            await asyncio.sleep(2)

    # Limpiar carpeta si falló y quedó vacía
    if os.path.exists(product_dir) and not os.listdir(product_dir):
        shutil.rmtree(product_dir)
        
    return {"status": "Error", "folder": '/'.join(parts), "videos": 0, "error": "Reintentos agotados"}

# ---------------------------------------------------------------------------
# LOOP PRINCIPAL
# ---------------------------------------------------------------------------
async def main():
    print("==========================================================")
    print("🎬 DESCARGADOR DE VIDEOS MP4 - NUEVOS JUGUETES (MAC OS)")
    print("==========================================================")
    
    if not os.path.exists(EXCEL_PATH):
        print(f"❌ No se encontró el archivo Excel en {EXCEL_PATH}")
        return

    # Leer el excel omitiendo las filas de cabecera para cargarlo crudo
    print(f"📄 Cargando Excel: '{EXCEL_PATH}'...")
    df_raw = pd.read_excel(EXCEL_PATH, sheet_name=0, header=None)
    
    products = []
    # Los datos reales empiezan en la fila 5 (indice 5, que corresponde a la Fila 6 en Excel)
    for idx in range(5, len(df_raw)):
        row = df_raw.iloc[idx]
        c1 = str(row[1]).strip() if pd.notna(row[1]) else ""
        c2 = str(row[2]).strip() if pd.notna(row[2]) else ""
        link = str(row[12]).strip() if pd.notna(row[12]) else ""
        
        if is_valid_url(link):
            products.append({
                "row_idx": idx + 1,
                "c1": c1,
                "c2": c2,
                "url": link
            })
            
    print(f"📊 Total de enlaces válidos de Alibaba encontrados: {len(products)}")
    if len(products) == 0:
        print("⚠️ No hay enlaces válidos para descargar.")
        return

    results_report = []

    async with async_playwright() as p:
        print("🌐 Iniciando Chromium en modo visible (no en segundo plano)...")
        browser_context = await p.chromium.launch_persistent_context(
            user_data_dir=SESSION_DATA_DIR,
            headless=False,
            viewport={"width": 1280, "height": 800},
            user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            args=["--disable-blink-features=AutomationControlled"]
        )
        
        page = await browser_context.new_page()

        async with aiohttp.ClientSession() as http_session:
            for idx, prod in enumerate(products, 1):
                print(f"\n----------------------------------------------------------")
                print(f"PRODUCTO {idx}/{len(products)} (Fila {prod['row_idx']})")
                print(f"----------------------------------------------------------")
                
                res = await process_product(
                    page, 
                    http_session, 
                    prod['row_idx'], 
                    prod['c1'], 
                    prod['c2'], 
                    prod['url']
                )
                
                results_report.append({
                    "Fila": prod['row_idx'],
                    "Codigo 1": prod['c1'],
                    "Codigo 2": prod['c2'],
                    "URL Alibaba": prod['url'],
                    "Estado": res['status'],
                    "Carpeta Destino": res['folder'],
                    "Videos Guardados": res['videos'],
                    "Error": res['error']
                })

        await browser_context.close()

    # Guardar reporte de resultados en Excel
    df_report = pd.DataFrame(results_report)
    df_report.to_excel(RESULT_EXCEL, index=False)
    print(f"\n✅ Proceso completado. Reporte guardado en {RESULT_EXCEL}")

if __name__ == "__main__":
    asyncio.run(main())
