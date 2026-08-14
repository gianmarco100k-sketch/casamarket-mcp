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
BASE_DOWNLOAD_DIR = "/Users/gianmarco/Desktop/IMAGEN-VIDEO"
SESSION_DATA_DIR = os.path.join(BASE_DIR, "session_data")
LOGS_DIR = os.path.join(BASE_DIR, "logs")
RESULT_EXCEL = os.path.join(BASE_DIR, "resultado_imagen_video.xlsx")
EXCEL_PATH = os.path.join(BASE_DIR, "NUEVOS JUGUETES.xlsx")

os.makedirs(BASE_DOWNLOAD_DIR, exist_ok=True)
os.makedirs(SESSION_DATA_DIR, exist_ok=True)
os.makedirs(LOGS_DIR, exist_ok=True)

logging.basicConfig(
    filename=os.path.join(LOGS_DIR, "error_imagen_video.log"),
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

def clean_alibaba_image_url(url: str) -> str:
    if not url or not isinstance(url, str):
        return None
    url = url.strip()
    if url.startswith("//"):
        url = "https:" + url
    if not url.startswith("http"):
        return None
    
    url_lower = url.lower()
    # Solo queremos imágenes del CDN de Alibaba
    if not ("alicdn.com" in url_lower or "alibaba.com" in url_lower or "aliexpress.com" in url_lower):
        return None
        
    # Omitir estrictamente iconos de interfaz, logos, flechas, etc.
    blocklist = [
        "icon", "arrow", "play", "logo", "loading", "shield", "check", "flag", 
        "supplier", "avatar", "profile", "zoom", "heart", "favorite", "share", 
        "like", "facebook", "twitter", "pinterest", "email", "mail", "whatsapp"
    ]
    if any(x in url_lower for x in blocklist):
        return None

    # Limpiar sufijos de tamaño de Alibaba para obtener la resolución original
    cleaned = re.sub(r'(\.(?:jpg|jpeg|png|webp|gif))_.*$', r'\1', url, flags=re.IGNORECASE)
    cleaned = cleaned.split('?')[0]  # Quitar parámetros de consulta
    return cleaned

async def download_media(session: aiohttp.ClientSession, url: str, is_video: bool = False) -> tuple:
    if not url or not url.startswith("http"):
        return None, None
    try:
        async with session.get(url, timeout=aiohttp.ClientTimeout(total=30)) as resp:
            if resp.status == 200:
                content = await resp.read()
                if is_video:
                    if len(content) > 100000:  # Video > 100KB
                        return content, ".mp4"
                else:
                    if len(content) > 1000:  # Imagen > 1KB
                        return content, ".jpg"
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
# PROCESAMIENTO DE UN PRODUCTO (IMÁGENES Y VIDEOS)
# ---------------------------------------------------------------------------
async def process_product(page, http_session, row_idx, c1, c2, url, retries=1):
    # Limpiar códigos y combinarlos en un nombre de carpeta plano (sin subdirectorios)
    p1 = c1.replace('/', '').replace('\\', '').strip()
    p2 = c2.replace('/', '').replace('\\', '').strip()
    
    if not p1 and not p2:
        folder_name = f"SIN_CODIGO_FILA_{row_idx}"
    else:
        folder_name = "-".join(p for p in [p1, p2] if p)
        
    # Sanitizar nombre de la carpeta final
    folder_name = re.sub(r'[\\/*?:"<>|]', '_', folder_name)
    folder_name = folder_name.strip()
    
    product_dir = os.path.join(BASE_DOWNLOAD_DIR, folder_name)
    images_dir = os.path.join(product_dir, "imagenes")
    videos_dir = os.path.join(product_dir, "videos")
    
    # Comprobar si ya existe la carpeta de imágenes con archivos
    if os.path.exists(images_dir) and len([f for f in os.listdir(images_dir) if not f.startswith(".")]) > 0:
        print(f"⏩ [OMITIDO] Ya tiene imágenes descargadas: {folder_name}")
        existing_v = len(os.listdir(videos_dir)) if os.path.exists(videos_dir) else 0
        return {
            "status": "Ya Existente", 
            "folder": folder_name, 
            "images": len(os.listdir(images_dir)), 
            "videos": existing_v, 
            "error": ""
        }

    print(f"\n📦 Procesando Fila {row_idx}: [{folder_name}]...")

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

            # Scroll leve para activar carga de galería y videos
            await page.evaluate("window.scrollTo(0, 300);")
            await asyncio.sleep(1.5)

            # --- EXTRAER IMÁGENES EXCLUSIVAMENTE DE LA GALERÍA PRINCIPAL ---
            # Identificar contenedores específicos de la galería en el DOM
            gallery_containers = [
                ".detail-gallery", ".main-image-thumb", ".gallery-info", 
                ".main-image", ".thumb-list", ".nav-list", "#gallery-container",
                ".main-layout", ".img-list", ".icbu-shop-gallery", ".detail-gallery-thumbs"
            ]
            
            dom_imgs = set()
            for container_sel in gallery_containers:
                container = await page.query_selector(container_sel)
                if container:
                    imgs = await container.query_selector_all("img")
                    for img in imgs:
                        for attr in ["src", "data-src", "data-lazy-src", "original-src", "data-original-src"]:
                            val = await img.get_attribute(attr)
                            clean = clean_alibaba_image_url(val)
                            if clean:
                                dom_imgs.add(clean)
            
            # Si los contenedores del DOM no capturaron nada por cambios de Alibaba, 
            # buscar en selectores específicos de la galería
            if not dom_imgs:
                fallback_gallery_selectors = [
                    ".main-image-thumb-item img", 
                    ".detail-gallery-thumb-item img", 
                    "[data-module='MainImage'] img", 
                    ".main-image img",
                    ".image-viewer img"
                ]
                for sel in fallback_gallery_selectors:
                    imgs = await page.query_selector_all(sel)
                    for img in imgs:
                        for attr in ["src", "data-src", "data-lazy-src", "original-src", "data-original-src"]:
                            val = await img.get_attribute(attr)
                            clean = clean_alibaba_image_url(val)
                            if clean:
                                dom_imgs.add(clean)

            # Limitar a máximo 10 imágenes y NUNCA usar fallback de código fuente de toda la página
            img_urls_list = list(dom_imgs)[:10]

            # --- EXTRAER VIDEOS ---
            dom_videos = set()
            v_elements = await page.query_selector_all("video, video source")
            for v_el in v_elements:
                v_src = await v_el.get_attribute("src")
                if v_src and ".mp4" in v_src.lower():
                    if v_src.startswith("//"): 
                        v_src = "https:" + v_src
                    dom_videos.add(v_src)

            # Intentar reproducir el video si está el icono
            try:
                play_btn = await page.query_selector('.video-icon, .play-icon, .detail-video-active')
                if play_btn:
                    await play_btn.click()
                    await asyncio.sleep(2)
            except Exception:
                pass

            all_videos = list(dom_videos.union(intercepted_videos))

            # --- DESCARGAR IMÁGENES ---
            os.makedirs(images_dir, exist_ok=True)
            image_count = 0
            img_hashes = set()
            
            print(f"  📥 Descargando imágenes de galería ({len(img_urls_list)} detectadas)...")
            for img_url in img_urls_list:
                content, ext = await download_media(http_session, img_url, is_video=False)
                if content:
                    im_hash = calculate_bytes_hash(content)
                    if im_hash not in img_hashes:
                        img_hashes.add(im_hash)
                        image_count += 1
                        filename = f"imagen_{image_count}.jpg"
                        with open(os.path.join(images_dir, filename), "wb") as f:
                            f.write(content)

            # --- DESCARGAR VIDEOS ---
            video_count = 0
            v_hashes = set()
            if len(all_videos) > 0:
                os.makedirs(videos_dir, exist_ok=True)
                print(f"  📥 Descargando videos ({len(all_videos)} detectados)...")
                for v_url in all_videos:
                    content, ext = await download_media(http_session, v_url, is_video=True)
                    if content:
                        v_hash = calculate_bytes_hash(content)
                        if v_hash not in v_hashes:
                            v_hashes.add(v_hash)
                            video_count += 1
                            filename = "video.mp4" if video_count == 1 else f"video_{video_count}.mp4"
                            with open(os.path.join(videos_dir, filename), "wb") as f:
                                f.write(content)
                
                # Si no se pudo guardar ningún video real, borrar la carpeta 'videos'
                if video_count == 0 and os.path.exists(videos_dir):
                    shutil.rmtree(videos_dir)

            # Si no se pudo bajar ninguna imagen ni video, limpiar el directorio del producto
            if image_count == 0 and video_count == 0:
                if os.path.exists(product_dir):
                    shutil.rmtree(product_dir)
                print("  ⚠️  [ALERTA] No se pudieron descargar medios para este producto. Omitido.")
                return {"status": "Sin Contenido", "folder": folder_name, "images": 0, "videos": 0, "error": "No se encontraron imágenes ni videos"}

            video_text = f"y {video_count} videos" if video_count > 0 else "sin videos"
            print(f"  ✨ Completado: {image_count} imágenes {video_text} en Escritorio/IMAGEN-VIDEO/{folder_name}")
            
            return {
                "status": "Completado",
                "folder": folder_name,
                "images": image_count,
                "videos": video_count,
                "error": ""
            }

        except Exception as e:
            err_msg = f"Error en intento {attempt}: {str(e)}"
            print(f"  ❌ {err_msg}")
            logging.error(f"Fila {row_idx} - {err_msg}")
            await asyncio.sleep(2)

    # Limpieza final si falla
    if os.path.exists(product_dir):
        has_files = False
        for root, dirs, files in os.walk(product_dir):
            if any(not f.startswith('.') for f in files):
                has_files = True
                break
        if not has_files:
            shutil.rmtree(product_dir)
            
    return {"status": "Error", "folder": folder_name, "images": 0, "videos": 0, "error": "Reintentos agotados"}

# ---------------------------------------------------------------------------
# LOOP PRINCIPAL
# ---------------------------------------------------------------------------
async def main():
    print("==========================================================")
    print("🎬 DESCARGADOR IMÁGENES + VIDEOS - NUEVOS JUGUETES (MAC OS)")
    print("==========================================================")
    
    if not os.path.exists(EXCEL_PATH):
        print(f"❌ No se encontró el archivo Excel en {EXCEL_PATH}")
        return

    print(f"📄 Cargando Excel: '{EXCEL_PATH}'...")
    df_raw = pd.read_excel(EXCEL_PATH, sheet_name=0, header=None)
    
    products = []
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
        print("🌐 Iniciando Chromium en modo visible...")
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
                    "Imágenes Guardadas": res['images'],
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
