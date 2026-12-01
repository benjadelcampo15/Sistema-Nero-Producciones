-- Sección de permisos de Cartas / Menús (va sola: un valor nuevo de enum no se
-- puede usar en la misma transacción en que se agrega).
--   ver    = ver las cartas, la vista previa y descargar el PDF
--   editar = modificar productos, precios, categorías y logos; duplicar y restaurar versiones
alter type public.seccion add value if not exists 'cartas';
