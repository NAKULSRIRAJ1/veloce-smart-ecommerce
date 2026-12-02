from decimal import Decimal
from django.core.management.base import BaseCommand
from products.models import Product
from products.catalog_metadata import CATALOG_METADATA_BY_SKU


def apply_catalog_metadata():
    updated = 0
    for product in Product.objects.all():
        meta = CATALOG_METADATA_BY_SKU.get(product.sku)
        if not meta:
            continue
        product.brand = meta['brand']
        product.warranty_info = meta['warranty_info']
        product.compatibility_tags = list(meta['compatibility_tags'])
        product.specifications = dict(meta['specifications'])
        product.discount_percent = Decimal(meta['discount_percent'])
        product.save(
            update_fields=[
                'brand',
                'warranty_info',
                'compatibility_tags',
                'specifications',
                'discount_percent',
                'updated_at',
            ]
        )
        updated += 1
    return updated


class Command(BaseCommand):
    help = 'Populate grounded brand, specifications, warranty, compatibility tags, and deal discounts on Product records.'

    def handle(self, *args, **options):
        updated = apply_catalog_metadata()
        self.stdout.write(self.style.SUCCESS(f'Synchronized grounded metadata for {updated} products.'))
