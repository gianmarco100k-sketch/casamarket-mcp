import os
import json
import datetime
import pandas as pd
from openpyxl import load_workbook
from openpyxl.styles import Alignment

# ---------------------------------------------------------------------------
# CONFIGURACIÓN
# ---------------------------------------------------------------------------
PROJECT_DIR = "/Users/gianmarco/code/casamarket-mcp"
SCRATCH_DIR = "/Users/gianmarco/.gemini/antigravity/brain/d9e47c31-fb52-43cb-939f-943f80988c9a/scratch"

desktop_path = os.path.join(os.path.expanduser("~"), "Desktop")
output_dir = os.path.join(desktop_path, "PRODUCTOS_SHOPIFY_COMPLETO")
datos_originales_dir = os.path.join(output_dir, "datos_originales")
excel_output_path = os.path.join(output_dir, "productos_shopify_completo.xlsx")

os.makedirs(output_dir, exist_ok=True)
os.makedirs(datos_originales_dir, exist_ok=True)

# ---------------------------------------------------------------------------
# REFORMULACIONES DE SHOPIFY PARA LOS 15 PRODUCTOS RESTANTES
# ---------------------------------------------------------------------------
reformulaciones_locales = {
    "Yw-698-713": {
        "titulo_shopify": "Excavadora de Juguete con Control Remoto y Pala de Metal",
        "descripcion_corta": "Divierte a los niños con esta excavadora a control remoto equipada con pala de metal resistente para un juego realista. Cuenta con luces y simulación de humo. Fabricada en plástico y metal, es perfecta para fomentar la coordinación ojo-mano.",
        "descripcion_completa": "¡Lleva la aventura de la construcción a casa con este increíble vehículo excavadora a control remoto! Diseñado con una pala de metal real y luces integradas, ofrece una experiencia de simulación realista de movimiento y humo. Su construcción de plástico y metal duradero garantiza resistencia al juego activo. Ideal para el entretenimiento de niños entusiastas de la maquinaria pesada en el Perú.",
        "caracteristicas_en_parrafo": "Esta excavadora de juguete a control remoto modelo YS-713A está fabricada en metal y plástico. Cuenta con funciones de pala metálica móvil, luces y simulación de humo. Proviene de Guangdong, China.",
        "ficha_tecnica": "- Material: Metal y Plástico\n- Funciones: Control remoto, pala móvil, luces y simulación de humo\n- Tipo: Excavadora de juguete teledirigida\n- Modelo: YS-713A\n- Origen: Guangdong, China"
    },
    "Yw-A007": {
        "titulo_shopify": "Máquina de Pinball Infantil Interactiva de Mesa",
        "descripcion_corta": "Esta colorida máquina de pinball de mesa para niños fomenta la interacción entre padres e hijos. Fabricada en plástico de alta calidad, es ideal para horas de entretenimiento en casa. Viene en una atractiva caja de color.",
        "descripcion_completa": "Disfruta en familia con la máquina de pinball de mesa diseñada para niños. Fabricada en plástico resistente y no tóxico, ayuda a desarrollar la destreza y los reflejos. Su tamaño es ideal para mesa. Presentado en caja de color para regalo, es ideal para el mercado peruano de juguetes didácticos.",
        "caracteristicas_en_parrafo": "Esta máquina de pinball interactiva de mesa está fabricada en plástico de alta calidad bajo el modelo RXGA000310 de la marca Ruixiang. Se presenta en caja de color para regalo y proviene de Guangdong, China.",
        "ficha_tecnica": "- Material: Plástico\n- Tipo: Máquina de pinball de juguete interactiva\n- Modelo: RXGA000310\n- Presentación: Caja de color\n- Origen: Guangdong, China"
    },
    "SIN_CODIGO_FILA_28": {
        "titulo_shopify": "Perro Robot Inteligente Programable con Control Remoto",
        "descripcion_corta": "Divertido perro robot interactivo y programable con control remoto para niños de todas las edades. Fabricado en plástico resistente, cuenta con funciones de conversación interactiva y programación de movimientos para incentivar la creatividad.",
        "descripcion_completa": "¡El compañero robótico ideal para el hogar! Este perro robot inteligente de Kyk Toys cuenta con programación avanzada que permite a los niños enseñarle trucos y secuencias de movimiento. Fabricado en plástico duradero y con luces, es perfecto para fomentar el aprendizaje tecnológico. Proviene de Guangdong, China.",
        "caracteristicas_en_parrafo": "Este perro robot inteligente programable está fabricado en plástico por Kyk Toys bajo el modelo 6606-6605. Proviene de Guangdong, China y sus medidas de cartón máster son 64.5 x 31.5 x 77.3 cm.",
        "ficha_tecnica": "- Material: Plástico\n- Funciones: Control remoto y programabilidad de movimientos\n- Tipo: Robot mascota interactivo\n- Modelo: 6606-6605\n- Origen: Guangdong, China"
    },
    "Yw-689-711": {
        "titulo_shopify": "Juego Sensorial Electrónico Recargable para Niños",
        "descripcion_corta": "Entretenido dispositivo sensorial interactivo recargable por USB para niños de 7 a 12 años. Fabricado en plástico y metal, estimula la motricidad fina y la memoria visual con luces y sonidos dinámicos.",
        "descripcion_completa": "Ideal para retar los reflejos, este juego sensorial interactivo cuenta con carga USB integrada para evitar pilas. Fabricado con materiales resistentes de metal y plástico, ofrece múltiples niveles para jugar solo o en familia. Diseñado para niños de edad escolar.",
        "caracteristicas_en_parrafo": "Este juego sensorial interactivo funciona con recarga USB y está fabricado en metal y plástico bajo el modelo M135. Proviene de Zhejiang, China.",
        "ficha_tecnica": "- Material: Metal y Plástico\n- Funciones: Recargable por USB, juego sensorial interactivo\n- Tipo: Dispositivo de juego sensorial electrónico\n- Modelo: M135\n- Origen: Zhejiang, China"
    },
    "QH9010": {
        "titulo_shopify": "Camión de Juguete a Control Remoto 2.4Ghz con Remolque",
        "descripcion_corta": "Divierte a los más pequeños con este camión remolque de juguete a control remoto de 2.4Ghz. Este vehículo a escala eléctrica es perfecto tanto para interiores como exteriores, permitiendo a los niños controlar el camión de manera sencilla gracias a su control de canales diseñado para principiantes. Está fabricado en plástico resistente y cuenta con un sistema de control inalámbrico que permite dirigir el vehículo con gran precisión. Es el regalo ideal para incentivar la coordinación y la diversión en casa con un juguete de alta velocidad y gran realismo.",
        "descripcion_completa": "¡Lleva la emoción de las carreteras a tu hogar con este increíble camión de juguete con remolque a control remoto! Diseñado especialmente para los pequeños aficionados a los vehículos de construcción y carga, este camión teledirigido cuenta con tecnología de control de 2.4Ghz, asegurando una conexión estable y sin interferencias durante el juego. Su diseño a escala 1:12 resalta detalles realistas del vehículo. El juguete está construido con plástico resistente y duradero, ideal para resistir horas de juego en interiores y exteriores. Cuenta con un sistema eléctrico sencillo de operar, lo que lo hace perfecto para operadores principiantes de 8 a 13 años. El control remoto permite una dirección fluida del camión y su remolque. Viene presentado en una atractiva caja de color lista para regalo, convirtiéndose en el artículo perfecto para cumpleaños o sorpresas. Importado con los más altos estándares de calidad, es una excelente opción de entretenimiento sano y dinámico para los niños en el Perú.",
        "caracteristicas_en_parrafo": "Este camión de juguete con remolque está fabricado en plástico y funciona de forma eléctrica mediante un sistema de control remoto de 2.4Ghz de 10 canales. Pertenece a la categoría de vehículos RC en carretera a escala 1:12 y es ideal para el uso de principiantes en interiores y exteriores. Se presenta en una caja de color, corresponde a los modelos KB043402 y KB043403, y las medidas de su embalaje son de 48.00 x 13.00 x 30.00 cm, con un empaque master de 12 unidades.",
        "ficha_tecnica": "- Material: Plástico\n- Funciones: Control remoto de 2.4Ghz y 10 canales de dirección\n- Tipo: Camión remolque a control remoto eléctrico (escala 1:12)\n- Modelo: KB043402 / KB043403\n- Presentación: Caja de color\n- Medidas: Embalaje de 48.00 * 13.00 * 30.00 cm\n- Unidades por caja: 12 unidades por cartón\n- Origen: Guangdong, China"
    },
    "Yw-YQ611-6": {
        "titulo_shopify": "Alfombra de Baile Electrónica con Bluetooth y Luces LED",
        "descripcion_corta": "Divertida alfombra de baile electrónica para niñas con Bluetooth y luces LED. Cuenta con 6 botones táctiles, 5 modos de juego interactivos y superficie de plástico antideslizante fácil de limpiar para horas de diversión musical.",
        "descripcion_completa": "¡Baila al ritmo de tu música favorita conectando tu celular por Bluetooth! Esta alfombra de baile eléctrica incluye 6 botones y 5 niveles de juego de luces LED para incentivar la actividad física de forma divertida. Fabricada en plástico duradero, es perfecta para el hogar y fiestas infantiles.",
        "caracteristicas_en_parrafo": "Esta alfombra de baile musical electrónica cuenta con conectividad Bluetooth, 6 botones y luces LED dinámicas. Está fabricada en plástico bajo el modelo 472497 por Topsky Toys y proviene de Guangdong, China.",
        "ficha_tecnica": "- Material: Plástico\n- Funciones: Bluetooth, luces LED, 6 botones, 5 modos de juego\n- Tipo: Alfombra musical de baile eléctrica\n- Modelo: 472497\n- Origen: Guangdong, China"
    },
    "Yw-MX-0051": {
        "titulo_shopify": "Tiburón de Juguete Impermeable a Control Remoto 2.4G",
        "descripcion_corta": "Increíble tiburón eléctrico impermeable a control remoto que simula el nado real de un pez en el agua. Fabricado en plástico resistente, cuenta con señal de 2.4Ghz y es perfecto para piscinas o tinas. Viene en caja de color.",
        "descripcion_completa": "¡Diversión acuática asegurada con este tiburón teledirigido biónico! Gracias a su diseño impermeable de alta fidelidad, puede nadar libremente en el agua mediante sus dos motores. Incluye control de 2.4Ghz para manejarlo de forma precisa. Perfecto para regalar en caja de color.",
        "caracteristicas_en_parrafo": "Este tiburón de juguete eléctrico impermeable a control remoto funciona en agua mediante transmisión de 2.4Ghz. Está fabricado en plástico bajo el modelo BGLT13, viene en caja de color y proviene de Guangdong, China. Sus medidas de cartón master son 45 x 37 x 50.5 cm.",
        "ficha_tecnica": "- Material: Plástico\n- Funciones: Control remoto de 2.4Ghz, nado simulado impermeable en agua\n- Tipo: Tiburón biónico a control remoto eléctrico\n- Modelo: BGLT13\n- Presentación: Caja de color\n- Origen: Guangdong, China"
    },
    "G228A": {
        "titulo_shopify": "Mini Máquina de Juego Atrapa Peluches Automática",
        "descripcion_corta": "Divertida mini máquina de garras automática de mesa para niños, ideal para atrapar pequeños peluches, juguetes o caramelos. Fabricada en plástico resistente, ofrece música festiva y simula una máquina arcade de centro comercial.",
        "descripcion_completa": "¡Trae la diversión de los salones arcade a casa! Esta máquina de garras para niños permite apilar y agarrar juguetes mediante su grúa con joystick. Desarrolla la paciencia y coordinación. Fabricada en plástico de alta calidad y muy fácil de operar.",
        "caracteristicas_en_parrafo": "Esta mini máquina arcade de garras automática funciona de manera eléctrica y está fabricada en plástico bajo el modelo KB310851. Proviene de Guangdong, China y las dimensiones del cartón master son 90 x 33.5 x 83 cm.",
        "ficha_tecnica": "- Material: Plástico\n- Tipo: Máquina de juego arcade de garras infantil\n- Modelo: KB310851\n- Origen: Guangdong, China"
    },
    "CH-356": {
        "titulo_shopify": "Lámpara de Escritorio con Luz de Ambiente Moderna y Colorida",
        "descripcion_corta": "Lámpara de ambiente creativa y moderna de diseño colorido para escritorio. Perfecta para decoración de dormitorios infantiles, salas de estar u oficinas, ofreciendo una luz suave y romántica.",
        "descripcion_completa": "Añade estilo a cualquier habitación con esta moderna lámpara de ambiente colorida. Ideal para crear espacios románticos y acogedores en el hogar o como luz nocturna en el dormitorio de los niños. Diseño moderno y minimalista de importación.",
        "caracteristicas_en_parrafo": "Esta lámpara decorativa de ambiente colorida para escritorio corresponde al modelo SD y proviene de Guangdong, China.",
        "ficha_tecnica": "- Tipo: Lámpara de ambiente decorativa para mesa\n- Modelo: SD\n- Origen: Guangdong, China"
    },
    "Yw-QH9010": {
        "titulo_shopify": "Camión de Juguete a Control Remoto 2.4Ghz con Remolque",
        "descripcion_corta": "Divierte a los más pequeños con este camión remolque de juguete a control remoto de 2.4Ghz. Este vehículo a escala eléctrica es perfecto tanto para interiores como exteriores, permitiendo a los niños controlar el camión de manera sencilla gracias a su control de canales diseñado para principiantes. Está fabricado en plástico resistente y cuenta con un sistema de control inalámbrico que permite dirigir el vehículo con gran precisión. Es el regalo ideal para incentivar la coordinación y la diversión en casa con un juguete de alta velocidad y gran realismo.",
        "descripcion_completa": "¡Lleva la emoción de las carreteras a tu hogar con este increíble camión de juguete con remolque a control remoto! Diseñado especialmente para los pequeños aficionados a los vehículos de construcción y carga, este camión teledirigido cuenta con tecnología de control de 2.4Ghz, asegurando una conexión estable y sin interferencias durante el juego. Su diseño a escala 1:12 resalta detalles realistas del vehículo. El juguete está construido con plástico resistente y duradero, ideal para resistir horas de juego en interiores y exteriores. Cuenta con un sistema eléctrico sencillo de operar, lo que lo hace perfecto para operadores principiantes de 8 a 13 años. El control remoto permite una dirección fluida del camión y su remolque. Viene presentado en una atractiva caja de color lista para regalo, convirtiéndose en el artículo perfecto para cumpleaños o sorpresas. Importado con los más altos estándares de calidad, es una excelente opción de entretenimiento sano y dinámico para los niños en el Perú.",
        "caracteristicas_en_parrafo": "Este camión de juguete con remolque está fabricado en plástico y funciona de forma eléctrica mediante un sistema de control remoto de 2.4Ghz de 10 canales. Pertenece a la categoría de vehículos RC en carretera a escala 1:12 y es ideal para el uso de principiantes en interiores y exteriores. Se presenta en una caja de color, corresponde a los modelos KB043402 y KB043403, y las medidas de su embalaje son de 48.00 x 13.00 x 30.00 cm, con un empaque master de 12 unidades.",
        "ficha_tecnica": "- Material: Plástico\n- Funciones: Control remoto de 2.4Ghz y 10 canales de dirección\n- Tipo: Camión remolque a control remoto eléctrico (escala 1:12)\n- Modelo: KB043402 / KB043403\n- Presentación: Caja de color\n- Medidas: Embalaje de 48.00 * 13.00 * 30.00 cm\n- Unidades por caja: 12 unidades por cartón\n- Origen: Guangdong, China"
    },
    "KDL819": {
        "titulo_shopify": "Volante de Juguete con Luces y Música para Niños",
        "descripcion_corta": "Divertido volante electrónico de auto de carreras para niños de 5 a 7 años. Fabricado en plástico de alta calidad, incluye luces interactivas, sonidos de motor y música para simular una experiencia de conducción realista. Viene en caja expositora.",
        "descripcion_completa": "¡Que empiece la carrera! Este juguete de simulación de conducción cuenta con volante realista, música alegre y efectos de sonido de motor para estimular la imaginación y coordinación de los niños. Presentado en una caja expositora, es ideal para exhibición en tienda y regalos de cumpleaños.",
        "caracteristicas_en_parrafo": "Este volante electrónico de auto de carreras cuenta con efectos de luz y sonido. Está fabricada en plástico por BGL bajo el modelo BGLKDL819, y se presenta en caja expositora. Proviene de Guangdong, China.",
        "ficha_tecnica": "- Material: Plástico\n- Funciones: Luces interactivas, efectos de sonido de motor y música\n- Tipo: Volante interactivo de juguete de simulación\n- Modelo: BGLKDL819\n- Presentación: Caja expositora\n- Origen: Guangdong, China"
    },
    "Yw-TW822-3": {
        "titulo_shopify": "Alfombra Musical Educativa para Bebés y Niños Pequeños",
        "descripcion_corta": "Divertida alfombra musical de silicona para bebés y niños pequeños. Incluye piano interactivo, teclas musicales y un divertido juego de rana sopla-pelotas para estimular la destreza temprana de forma didáctica. Viene en caja de color.",
        "descripcion_completa": "Estimula el aprendizaje temprano y los sentidos de tu bebé con este set de alfombra musical. Fabricada en silicona higiénica y de grado seguro por Denko, cuenta con sonidos de piano y un divertido juego educativo de rana. Perfecto para regalar en caja de color.",
        "caracteristicas_en_parrafo": "Esta manta interactiva musical de juguete está fabricada en silicona y cuenta con piano integrado y juego educativo de rana. Fabricada por Denko bajo el modelo DK01426588, se presenta en caja de color y proviene de Guangdong, China.",
        "ficha_tecnica": "- Material: Silicona\n- Funciones: Teclas musicales de piano y juego educativo interactivo\n- Tipo: Alfombra de juego musical infantil\n- Modelo: DK01426588\n- Presentación: Caja de color\n- Origen: Guangdong, China"
    },
    "G230A": {
        "titulo_shopify": "Mini Máquina de Garras Eléctrica Cohete Espacial",
        "descripcion_corta": "Hermosa mini máquina de garras automática de juguete en forma de cohete espacial. Fabricada en material ABS resistente y seguro, cuenta con controles para agarrar dulces o peluches en casa de forma divertida. Viene en caja de color.",
        "descripcion_completa": "¡Despega hacia la diversión con esta grúa de peluches modelo cohete! Ideal para incentivar el juego imaginativo en niños de 2 a 13 años. Con controles simples y amigables para niños pequeños, se presenta en caja de color para regalo.",
        "caracteristicas_en_parrafo": "Esta mini máquina de garras de juguete tiene un diseño temático de cohete espacial y está fabricada en material ABS bajo el modelo G230A. Se presenta en caja de color para regalo y proviene de Guangdong, China.",
        "ficha_tecnica": "- Material: ABS\n- Tipo: Máquina de garra arcade infantil temática de cohete\n- Modelo: G230A\n- Presentación: Caja de color\n- Origen: Guangdong, China"
    },
    "PM-190": {
        "titulo_shopify": "Caja Fuerte Disimulada en Forma de Libro Vintage Ruta 66",
        "descripcion_corta": "Práctica caja fuerte de seguridad metálica disimulada con forma de libro antiguo de la Ruta 66. Equipada con combinación de bloqueo, es ideal para resguardar objetos valiosos de forma discreta en estanterías de casa.",
        "descripcion_completa": "Protege tus pertenencias importantes de manera discreta con esta caja fuerte oculta en forma de libro. Fabricada con exterior de plástico y una robusta caja de metal interior con cerradura de seguridad, simula a la perfección un libro de la Ruta 66 para mezclarse en cualquier biblioteca.",
        "caracteristicas_en_parrafo": "Esta caja fuerte de seguridad está camuflada en forma de libro vintage. Está fabricada en metal y plástico por Yosec, y proviene de Zhejiang, China.",
        "ficha_tecnica": "- Material: Metal y Plástico\n- Funciones: Cerradura de seguridad oculta\n- Tipo: Caja fuerte camuflada de libro vintage\n- Origen: Zhejiang, China"
    },
    "PM-191": {
        "titulo_shopify": "Caja Fuerte Camuflada en Forma de Libro con Combinación para Niños",
        "descripcion_corta": "Divertida caja fuerte oculta en forma de libro para niños de la marca Weichi, equipada con cerradura de combinación digital electrónica. Fabricada en material ABS y aleación de zinc, es ideal como regalo para guardar ahorros.",
        "descripcion_completa": "Fomenta el hábito del ahorro de forma divertida con esta caja de seguridad en forma de libro. La robusta construcción interior de aleación de zinc y el exterior de plástico ABS garantizan una larga durabilidad. Su combinación digital electrónica asegura que solo el dueño tenga acceso a sus tesoros.",
        "caracteristicas_en_parrafo": "Esta caja de seguridad oculta para niños tiene forma de libro y funciona con cerradura de combinación digital. Está fabricada en plástico ABS y aleación de zinc por Weichi bajo el modelo LD802. Proviene de Zhejiang, China.",
        "ficha_tecnica": "- Material: ABS y aleación de zinc\n- Funciones: Cerradura de combinación digital electrónica\n- Tipo: Caja de seguridad infantil en forma de libro\n- Modelo: LD802\n- Origen: Zhejiang, China"
    }
}

def main():
    print("📄 Escaneando archivos temporales raw en el directorio de scratch...")
    raw_files = [f for f in os.listdir(SCRATCH_DIR) if f.endswith("_raw.json")]
    
    if not raw_files:
        print("⚠️ No se encontraron archivos temporales *_raw.json.")
        return

    results = []
    
    for file_name in raw_files:
        file_path = os.path.join(SCRATCH_DIR, file_name)
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                raw_data = json.load(f)
        except Exception as e:
            print(f"⚠️ Error leyendo {file_name}: {e}")
            continue
            
        code = raw_data.get("code")
        c1 = raw_data.get("c1", "")
        c2 = raw_data.get("c2", "")
        url = raw_data.get("url", "")
        estado = raw_data.get("status", "Error de carga")
        error_text = raw_data.get("error", "")
        
        # 1. Comprobar si ya existe una traducción válida previa en datos_originales
        final_json_path = os.path.join(datos_originales_dir, f"{code}.json")
        ref = None
        
        if os.path.exists(final_json_path):
            try:
                with open(final_json_path, "r", encoding="utf-8") as jf:
                    saved = json.load(jf)
                    if "shopify_reformatted" in saved and saved["shopify_reformatted"]:
                        ref = saved["shopify_reformatted"]
                        print(f"⏩ [LEÍDO] Traducción previa cargada de disco para: {code}")
            except Exception:
                pass
                
        # 2. Si no tiene traducción previa, buscar si la tenemos en las reformulaciones locales hardcodeadas
        if not ref and code in reformulaciones_locales:
            ref = reformulaciones_locales[code]
            # Guardar en archivo JSON final de datos_originales
            if estado == "Cargado":
                final_json = {
                    **raw_data,
                    "shopify_reformatted": ref
                }
                with open(final_json_path, "w", encoding="utf-8") as jf:
                    json.dump(final_json, jf, ensure_ascii=False, indent=4)
                print(f"✍️ [COMPLETADO LOCALMENTE] Guardado JSON final de: {code}")

        # 3. Armar la estructura del reporte Excel
        if estado == "Cargado" and ref:
            results.append({
                "CODIGO": code,
                "URL_ALIBABA": url,
                "TITULO_ORIGINAL": raw_data.get("title_original", ""),
                "DESCRIPCION_ORIGINAL": raw_data.get("description_original", ""),
                "CARACTERISTICAS_ORIGINALES": json.dumps(raw_data.get("attributes_original", {}), ensure_ascii=False),
                "TITULO_SHOPIFY": ref.get("titulo_shopify", ""),
                "DESCRIPCION_CORTA": ref.get("descripcion_corta", ""),
                "DESCRIPCION_COMPLETA": ref.get("descripcion_completa", ""),
                "CARACTERISTICAS_EN_PARRAFO": ref.get("caracteristicas_en_parrafo", ""),
                "FICHA_TECNICA": ref.get("ficha_tecnica", ""),
                "ESTADO": "Completado",
                "ERROR": "",
                "FECHA_PROCESAMIENTO": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            })
        else:
            # Producto con error
            results.append({
                "CODIGO": code,
                "URL_ALIBABA": url,
                "TITULO_ORIGINAL": raw_data.get("title_original", "") if estado == "Cargado" else "",
                "DESCRIPCION_ORIGINAL": raw_data.get("description_original", "") if estado == "Cargado" else "",
                "CARACTERISTICAS_ORIGINALES": json.dumps(raw_data.get("attributes_original", {}), ensure_ascii=False) if estado == "Cargado" else "",
                "TITULO_SHOPIFY": "",
                "DESCRIPCION_CORTA": "",
                "DESCRIPCION_COMPLETA": "",
                "CARACTERISTICAS_EN_PARRAFO": "",
                "FICHA_TECNICA": "",
                "ESTADO": estado,
                "ERROR": error_text if error_text else "Fallo en traducción o no disponible",
                "FECHA_PROCESAMIENTO": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            })

    # Guardar reporte final
    df = pd.DataFrame(results)
    df.to_excel(excel_output_path, index=False)
    
    # Formatear Excel
    try:
        wb = load_workbook(excel_output_path)
        ws = wb.active
        ws.freeze_panes = "A2"
        
        for col in ws.columns:
            max_len = 0
            col_letter = col[0].column_letter
            
            for cell in col:
                val_str = str(cell.value or '')
                max_len = max(max_len, len(val_str))
                
                if col_letter in ['D', 'E', 'G', 'H', 'I', 'J']:  
                    cell.alignment = Alignment(wrap_text=True, vertical="top")
                else:
                    cell.alignment = Alignment(vertical="top")
            
            adjusted_width = min(max(max_len + 3, 10), 50)
            ws.column_dimensions[col_letter].width = adjusted_width
            
        wb.save(excel_output_path)
        print(f"\n📊 Excel final completo formateado en: {excel_output_path}")
        
    except Exception as e:
        print(f"⚠️ Error formateando el Excel: {e}")

if __name__ == "__main__":
    main()
