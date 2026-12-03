"""Corrige productos agregados desde el catálogo antes de que se vendieran por unidad.

Antes, "Paracetamol, Caja x 100" quedaba con presentación "Caja x 100" pero precio por tableta y 1 unidad por
empaque. Ahora se vende por tableta y se compra por caja de 100. Solo se tocan las presentaciones que siguen tal
como salieron del catálogo (mismo nombre, 1 unidad por empaque); el costo por unidad no cambia.
"""

import re

from django.db import migrations

PACK_COUNT_PATTERN = re.compile(r"^\s*(?P<pack>[^\d\s]+)\s*x\s*(?P<count>\d+)\s*$", re.IGNORECASE)
UNIT_DOSAGE_FORMS = ("tableta", "cápsula", "capsula", "comprimido", "gragea", "pastilla", "óvulo", "ovulo", "sobre")


def unit_name(dosage_form):
    first = (dosage_form or "").strip().split(" ")[0].rstrip(",/")
    return first.capitalize() if first.lower() in UNIT_DOSAGE_FORMS else "Unidad"


def sell_catalog_medicines_by_unit(apps, schema_editor):
    MasterProduct = apps.get_model("digemid", "MasterProduct")
    ProductVariant = apps.get_model("catalog", "ProductVariant")
    masters = {}
    for master in MasterProduct.objects.exclude(product_type="SUPPLY").exclude(presentation=""):
        match = PACK_COUNT_PATTERN.match(master.presentation)
        if match and int(match.group("count")) > 1:
            masters[master.digemid_code] = (master, int(match.group("count")))
    if not masters:
        return
    variants = ProductVariant.objects.filter(
        product__digemid_code__in=list(masters), purchase_factor=1, sale_factor=1
    ).select_related("product")
    for variant in variants:
        master, count = masters[variant.product.digemid_code]
        if variant.presentation != master.presentation[:120]:
            continue
        variant.presentation = unit_name(master.dosage_form)
        variant.purchase_factor = count
        variant.purchase_pack_price = variant.purchase_pack_price * count
        variant.save(update_fields=["presentation", "purchase_factor", "purchase_pack_price"])


class Migration(migrations.Migration):
    dependencies = [
        ("digemid", "0002_masterproduct_base_catalog_fields"),
        ("catalog", "0003_product_usual_supplier"),
    ]

    operations = [migrations.RunPython(sell_catalog_medicines_by_unit, migrations.RunPython.noop)]
