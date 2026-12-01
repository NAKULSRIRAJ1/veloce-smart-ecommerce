from datetime import timedelta
from decimal import Decimal
import random
import uuid

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from accounts.models import User
from customers.models import Customer
from orders.models import Order, OrderItem
from payments.models import Payment
from products.models import Category, InventoryLog, Product
from recommendations.models import ProductInteraction, RecommendationLog
from ai_engine.forecasting_service import generate_and_store_forecasts
from ai_engine.models import AssistantSession, DemandForecast, ProductReview
from ai_engine.sentiment_service import classify_review_sentiment


CATEGORIES_DATA = [
    ('Audio & Acoustics', 'Studio headphones, wireless earbuds, smart speakers, and Hi-Fi DACs.'),
    ('Computing & Workspace', 'Ultrabooks, mechanical keyboards, 4K monitors, and ergonomic docks.'),
    ('Smart Home & Living', 'Ambient lighting, air purifiers, smart thermostats, and connected hubs.'),
    ('Photography & Optics', 'Mirrorless cameras, prime lenses, gimbals, and studio lighting.'),
    ('Wearables & Fitness', 'Smartwatches, health rings, GPS trackers, and recovery gear.'),
    ('Carry & Accessories', 'Minimalist backpacks, leather sleeves, GaN chargers, and travel kits.'),
]

PRODUCTS_DATA = [
    # Audio & Acoustics (6)
    ('Aether Studio ANC Headphones', 'AUD-ANC-101', 'Audio & Acoustics', '349.00', 28, '4.85',
     'Flagship wireless over-ear headphones with adaptive noise cancellation, 45-hour battery, and lossless USB-C audio.',
     'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=80'),
    ('Pulse Pro True Wireless Earbuds', 'AUD-TWS-102', 'Audio & Acoustics', '199.00', 42, '4.70',
     'Spatial audio earbuds with dual-driver clarity, wireless charging case, and IPX5 sweat resistance.',
     'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=800&q=80'),
    ('Sonos-Style Horizon Smart Speaker', 'AUD-SPK-103', 'Audio & Acoustics', '279.00', 7, '4.65',
     '360-degree room-filling wireless speaker with acoustic calibration and multi-room Wi-Fi streaming.',
     'https://images.unsplash.com/photo-1589003077984-894e133dabab?auto=format&fit=crop&w=800&q=80'),
    ('Clarity Desktop Hi-Fi DAC Amp', 'AUD-DAC-104', 'Audio & Acoustics', '159.00', 19, '4.60',
     'Balanced aluminum headphone amplifier and 32-bit DAC for audiophile desk setups.',
     'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=800&q=80'),
    ('Nomad Compact Bluetooth Speaker', 'AUD-NOM-105', 'Audio & Acoustics', '89.00', 34, '4.50',
     'Waterproof portable Bluetooth 5.3 speaker with anodized grille and 18-hour playback.',
     'https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=800&q=80'),
    ('Studio Condenser USB Microphone', 'AUD-MIC-106', 'Audio & Acoustics', '129.00', 5, '4.75',
     'Broadcast-grade cardioid condenser microphone with zero-latency monitoring and pop filter.',
     'https://images.unsplash.com/photo-1590602847861-f357a9332bbc?auto=format&fit=crop&w=800&q=80'),

    # Computing & Workspace (6)
    ('Keychron Tactile Mechanical Keyboard', 'CMP-KBD-201', 'Computing & Workspace', '149.00', 25, '4.90',
     'Hot-swappable wireless 75% CNC aluminum mechanical keyboard with PBT keycaps and Mac/Win layout.',
     'https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=800&q=80'),
    ('Precision Ergonomic Wireless Mouse', 'CMP-MSE-202', 'Computing & Workspace', '99.00', 38, '4.80',
     '8000 DPI darkfield sensor mouse with electromagnetic scroll wheel and multi-device pairing.',
     'https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?auto=format&fit=crop&w=800&q=80'),
    ('Luminary 27-Inch 4K IPS Monitor', 'CMP-MON-203', 'Computing & Workspace', '549.00', 9, '4.85',
     'Factory-calibrated 4K UHD USB-C display with 98% DCI-P3 color accuracy and 90W power delivery.',
     'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&w=800&q=80'),
    ('AeroBook 14 Creator Ultrabook', 'CMP-LPT-204', 'Computing & Workspace', '1299.00', 11, '4.92',
     'Ultra-thin magnesium alloy laptop with 16-core processor, 32GB unified memory, and OLED display.',
     'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=800&q=80'),
    ('Thunderbolt 4 Pro Desk Hub', 'CMP-HUB-205', 'Computing & Workspace', '219.00', 22, '4.60',
     '12-in-1 aluminum workstation dock supporting dual 4K displays, 2.5Gb Ethernet, and SD UHS-II.',
     'https://images.unsplash.com/photo-1625842268584-8f3296236761?auto=format&fit=crop&w=800&q=80'),
    ('Machined Aluminum Laptop Stand', 'CMP-STD-206', 'Computing & Workspace', '69.00', 48, '4.55',
     'Elevated ergonomic desk riser with silicone padding and integrated cable pass-through.',
     'https://images.unsplash.com/photo-1611186871348-b1ce696e52c9?auto=format&fit=crop&w=800&q=80'),

    # Smart Home & Living (5)
    ('Halo Minimalist Smart Desk Lamp', 'SMT-LMP-301', 'Smart Home & Living', '119.00', 26, '4.70',
     'Asymmetric glare-free LED task bar with auto-dimming ambient light sensor and warm/cool dial.',
     'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=800&q=80'),
    ('PureAir HEPA-13 Smart Purifier', 'SMT-AIR-302', 'Smart Home & Living', '249.00', 8, '4.75',
     'Whisper-quiet medical-grade air purifier with real-time PM2.5 sensor and mobile app scheduling.',
     'https://images.unsplash.com/photo-1585771724684-38269d6639fd?auto=format&fit=crop&w=800&q=80'),
    ('Aura Smart Glass Thermostat', 'SMT-THM-303', 'Smart Home & Living', '189.00', 15, '4.60',
     'Energy-saving learning climate controller with presence detection and Matter smart home support.',
     'https://images.unsplash.com/photo-1558002038-1055907df827?auto=format&fit=crop&w=800&q=80'),
    ('Barista Precision Gooseneck Kettle', 'SMT-KTL-304', 'Smart Home & Living', '145.00', 0, '4.88',
     'Variable temperature matte-black pour-over kettle with PID thermal control and brew stopwatch.',
     'https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?auto=format&fit=crop&w=800&q=80'),
    ('Lumen Color Ambience Light Strip', 'SMT-LED-305', 'Smart Home & Living', '59.00', 40, '4.45',
     'Addressable Wi-Fi RGBIC bias lighting strip for monitors, shelving, and living room accents.',
     'https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?auto=format&fit=crop&w=800&q=80'),

    # Photography & Optics (5)
    ('Fujinon-Style X100 Mirrorless Camera', 'PHO-CAM-401', 'Photography & Optics', '1399.00', 10, '4.95',
     'APS-C rangefinder mirrorless camera with 23mm f/2 prime lens, film simulations, and 4K60 video.',
     'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=800&q=80'),
    ('Cinema 35mm f/1.4 Prime Lens', 'PHO-LNS-402', 'Photography & Optics', '649.00', 14, '4.85',
     'Fast aperture portrait and street photography prime lens with weather sealing and silent AF.',
     'https://images.unsplash.com/photo-1617005082133-548c4dd27f35?auto=format&fit=crop&w=800&q=80'),
    ('Carbon Fiber Travel Tripod', 'PHO-TRP-403', 'Photography & Optics', '179.00', 21, '4.68',
     'Lightweight 1.1kg carbon travel tripod with Arca-Swiss ball head and inverted macro column.',
     'https://images.unsplash.com/photo-1502920917128-1aa500764cbd?auto=format&fit=crop&w=800&q=80'),
    ('Pocket Bi-Color LED Studio Panel', 'PHO-LED-404', 'Photography & Optics', '79.00', 31, '4.55',
     'CRI 97+ magnetic pocket video light with adjustable 2500K-8500K color temperature and diffuser.',
     'https://images.unsplash.com/photo-1542038784456-1ea8e935640e?auto=format&fit=crop&w=800&q=80'),
    ('3-Axis Handheld Smartphone Gimbal', 'PHO-GMB-405', 'Photography & Optics', '139.00', 6, '4.62',
     'Foldable motorized stabilizer with AI subject tracking and built-in extension rod.',
     'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?auto=format&fit=crop&w=800&q=80'),

    # Wearables & Fitness (5)
    ('Chronos Titanium Smartwatch', 'WRB-WTC-501', 'Wearables & Fitness', '399.00', 18, '4.82',
     'Sapphire crystal AMOLED fitness watch with dual-band GPS, ECG sensor, and 10-day battery life.',
     'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80'),
    ('Vitals Horizon Smart Ring Gen 3', 'WRB-RNG-502', 'Wearables & Fitness', '299.00', 16, '4.74',
     'Lightweight titanium sleep, HRV, and recovery tracker ring with 7-day charge.',
     'https://images.unsplash.com/photo-1579586337278-3befd40fd17a?auto=format&fit=crop&w=800&q=80'),
    ('Minimalist Classic Analog Watch', 'WRB-ANL-503', 'Wearables & Fitness', '185.00', 24, '4.65',
     'Brushed stainless steel minimalist wristwatch with Italian leather strap and Japanese quartz.',
     'https://images.unsplash.com/photo-1524805444758-089113d48a6d?auto=format&fit=crop&w=800&q=80'),
    ('Pulse Sport Bone Conduction Headphones', 'WRB-BON-504', 'Wearables & Fitness', '129.00', 29, '4.58',
     'Open-ear titanium running headphones with IP68 waterproofing for road cycling and swimming.',
     'https://images.unsplash.com/photo-1484704849700-f032a568e944?auto=format&fit=crop&w=800&q=80'),
    ('DeepTissue Percussion Recovery Gun', 'WRB-REC-505', 'Wearables & Fitness', '169.00', 13, '4.71',
     'Brushless quiet percussive therapy massager with 5 attachments and pressure sensor.',
     'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=800&q=80'),

    # Carry & Accessories (5)
    ('Metro Tech Commuter Backpack 22L', 'ACC-BAG-601', 'Carry & Accessories', '165.00', 30, '4.86',
     'Weatherproof ballistic nylon daypack with suspended 16-inch laptop vault and luggage pass-through.',
     'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=800&q=80'),
    ('GaN 140W 4-Port Fast Charger', 'ACC-CHG-602', 'Carry & Accessories', '79.00', 55, '4.80',
     'Compact Gallium Nitride travel power brick with three USB-C PD 3.1 ports and foldable prongs.',
     'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?auto=format&fit=crop&w=800&q=80'),
    ('Full-Grain Leather Tech Organizer', 'ACC-ORG-603', 'Carry & Accessories', '65.00', 27, '4.60',
     'Clamshell travel pouch for cables, SSDs, power banks, and adapters with YKK AquaGuard zippers.',
     'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=800&q=80'),
    ('MagSafe Valet Wireless Charging Tray', 'ACC-VAL-604', 'Carry & Accessories', '115.00', 8, '4.72',
     'Belgian linen and walnut 3-in-1 Qi2 bedside charging valet for phone, watch, and earbuds.',
     'https://images.unsplash.com/photo-1586953208448-b95a79798f07?auto=format&fit=crop&w=800&q=80'),
    ('Polarized Acetate Classic Sunglasses', 'ACC-SUN-605', 'Carry & Accessories', '135.00', 33, '4.67',
     'Hand-finished Japanese acetate frames with anti-reflective polarized UV400 lenses.',
     'https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=800&q=80'),
]

CUSTOMERS_DATA = [
    ('Aarav Sharma', 'aarav.sharma@example.com', '+91 98201 11223', 'Mumbai'),
    ('Priya Nair', 'priya.nair@example.com', '+91 98450 22334', 'Bengaluru'),
    ('Rohan Verma', 'rohan.verma@example.com', '+91 98111 33445', 'New Delhi'),
    ('Ananya Iyer', 'ananya.iyer@example.com', '+91 98401 44556', 'Chennai'),
    ('Vikram Patel', 'vikram.patel@example.com', '+91 98250 55667', 'Ahmedabad'),
    ('Meera Joshi', 'meera.joshi@example.com', '+91 98220 66778', 'Pune'),
    ('Kabir Malhotra', 'kabir.malhotra@example.com', '+91 98765 77889', 'Chandigarh'),
    ('Sneha Reddy', 'sneha.reddy@example.com', '+91 98490 88990', 'Hyderabad'),
    ('Arjun Kapoor', 'arjun.kapoor@example.com', '+91 98300 99001', 'Kolkata'),
    ('Divya Menon', 'divya.menon@example.com', '+91 98950 10112', 'Kochi'),
    ('Siddharth Rao', 'siddharth.rao@example.com', '+91 98800 21223', 'Bengaluru'),
    ('Neha Gupta', 'neha.gupta@example.com', '+91 98102 32334', 'Gurugram'),
    ('Karan Deshmukh', 'karan.deshmukh@example.com', '+91 98230 43445', 'Pune'),
    ('Ishita Bose', 'ishita.bose@example.com', '+91 98311 54556', 'Kolkata'),
    ('Aditya Kulkarni', 'aditya.kulkarni@example.com', '+91 98212 65667', 'Mumbai'),
    ('Demo Shopper', 'customer@smartecom.demo', '+91 90000 11111', 'Bengaluru'),
]


class Command(BaseCommand):
    help = 'Populate database with realistic demonstration data (products, customers, orders, payments, interactions).'

    def add_arguments(self, parser):
        parser.add_argument('--reset', action='store_true', help='Clear existing sample data before reseeding.')

    @transaction.atomic
    def handle(self, *args, **options):
        if options.get('reset'):
            AssistantSession.objects.all().delete()
            DemandForecast.objects.all().delete()
            ProductReview.objects.all().delete()
            RecommendationLog.objects.all().delete()
            ProductInteraction.objects.all().delete()
            Payment.objects.all().delete()
            OrderItem.objects.all().delete()
            Order.objects.all().delete()
            InventoryLog.objects.all().delete()
            Product.objects.all().delete()
            Category.objects.all().delete()
            Customer.objects.all().delete()
            User.objects.filter(is_superuser=False).delete()
            self.stdout.write(self.style.WARNING('Cleared existing data.'))

        if Product.objects.exists() and not options.get('reset'):
            self.stdout.write(self.style.NOTICE('Database already seeded. Run with --reset to reseed.'))
            return

        # 1. Admin & Store Manager accounts
        admin_email = 'admin@smartecom.demo'
        if not User.objects.filter(email=admin_email).exists():
            User.objects.create_superuser(
                email=admin_email,
                name='Platform Admin',
                password='AdminPassword123!',
            )

        manager_email = 'manager@smartecom.demo'
        if not User.objects.filter(email=manager_email).exists():
            User.objects.create_user(
                email=manager_email,
                name='Store Manager',
                password='ManagerPass123!',
                role=User.ROLE_MANAGER,
                is_staff=True,
            )

        # 2. Categories
        category_map = {}
        for name, desc in CATEGORIES_DATA:
            cat, _ = Category.objects.get_or_create(name=name, defaults={'description': desc})
            category_map[name] = cat

        # 3. Products (32 products)
        products = []
        for name, sku, cat_name, price, stock, rating, desc, img in PRODUCTS_DATA:
            prod, _ = Product.objects.get_or_create(
                sku=sku,
                defaults={
                    'name': name,
                    'category': category_map[cat_name],
                    'price': Decimal(price),
                    'stock': stock,
                    'rating': Decimal(rating),
                    'description': desc,
                    'image_url': img,
                    'is_active': True,
                },
            )
            products.append(prod)
            if prod.stock > 0:
                InventoryLog.objects.create(
                    product=prod,
                    change_amount=prod.stock,
                    previous_stock=0,
                    new_stock=prod.stock,
                    reason=InventoryLog.REASON_RESTOCK,
                    note='Initial catalog seed stock',
                )

        # 4. Customers (16 customers)
        customers = []
        for name, email, phone, city in CUSTOMERS_DATA:
            user, created = User.objects.get_or_create(
                email=email,
                defaults={'name': name, 'role': User.ROLE_CUSTOMER},
            )
            if created:
                user.set_password('CustomerPass123!')
                user.save()
            cust, _ = Customer.objects.get_or_create(
                email=email,
                defaults={'user': user, 'name': name, 'phone': phone, 'city': city},
            )
            customers.append(cust)

        # 5. Historical Orders (36 orders across past 6 months) with realistic cluster affinities
        rng = random.Random(42)
        now = timezone.now()
        # Group products by cluster so collaborative filtering learns meaningful buyer clusters
        audio_comp = products[0:12]
        photo_carry = products[17:32]
        home_wear = products[12:27]
        in_stock_products = [p for p in products if p.stock > 0]

        methods = [Payment.METHOD_CARD, Payment.METHOD_UPI, Payment.METHOD_CASH]
        created_orders = []

        for idx in range(36):
            cust = customers[idx % len(customers)]
            # Assign product affinity pool based on customer index to create realistic collaborative patterns
            if idx % 3 == 0:
                pool = [p for p in audio_comp if p.stock > 0]
            elif idx % 3 == 1:
                pool = [p for p in photo_carry if p.stock > 0]
            else:
                pool = [p for p in home_wear if p.stock > 0]

            if len(pool) < 2:
                pool = in_stock_products

            chosen = rng.sample(pool, k=rng.randint(1, 3))
            # Spread orders over last 165 days
            days_ago = rng.randint(1, 165)
            order_dt = now - timedelta(days=days_ago, hours=rng.randint(1, 20))

            if idx < 26:
                order_status = Order.STATUS_COMPLETED
                pay_status = Payment.STATUS_PAID
            elif idx < 32:
                order_status = Order.STATUS_PENDING
                pay_status = Payment.STATUS_PAID if idx % 2 == 0 else Payment.STATUS_PENDING
            else:
                order_status = Order.STATUS_CANCELLED
                pay_status = Payment.STATUS_REFUNDED if idx % 2 == 0 else Payment.STATUS_PENDING

            total = Decimal('0.00')
            line_specs = []
            for prod in chosen:
                qty = rng.randint(1, 2)
                total += prod.price * qty
                line_specs.append((prod, qty, prod.price))

            order = Order.objects.create(
                customer=cust,
                status=order_status,
                total_amount=total,
                shipping_name=cust.name,
                shipping_address=f'{100 + idx} Innovation Avenue, Sector {(idx % 9) + 1}',
                shipping_city=cust.city or 'Bengaluru',
                shipping_phone=cust.phone or '+91 98000 00000',
                stock_deducted=(pay_status == Payment.STATUS_PAID),
                stock_restored=(pay_status == Payment.STATUS_REFUNDED),
                is_sample=True,
            )
            Order.objects.filter(pk=order.pk).update(order_date=order_dt)

            for prod, qty, unit_price in line_specs:
                OrderItem.objects.create(
                    order=order,
                    product=prod,
                    quantity=qty,
                    price=unit_price,
                )
                inter = ProductInteraction.objects.create(
                    customer=cust,
                    product=prod,
                    interaction_type=ProductInteraction.TYPE_PURCHASE,
                    is_sample=True,
                )
                ProductInteraction.objects.filter(pk=inter.pk).update(created_at=order_dt)

            method = methods[idx % len(methods)]
            payment = Payment.objects.create(
                order=order,
                amount=total,
                method=method,
                status=pay_status,
                transaction_ref=f'SEED-{method}-{uuid.uuid4().hex[:8].upper()}',
                is_sample=True,
            )
            Payment.objects.filter(pk=payment.pk).update(created_at=order_dt)
            created_orders.append(order)

        # 6. Product Browsing & Cart Interactions for realistic Content + Collaborative signals
        for cust_idx, cust in enumerate(customers):
            pool = audio_comp if cust_idx % 2 == 0 else photo_carry
            viewed = rng.sample(pool, k=min(4, len(pool)))
            for p_idx, prod in enumerate(viewed):
                itype = ProductInteraction.TYPE_ADD_TO_CART if p_idx == 0 else ProductInteraction.TYPE_VIEW
                inter = ProductInteraction.objects.create(
                    customer=cust,
                    product=prod,
                    interaction_type=itype,
                    is_sample=True,
                )
                ProductInteraction.objects.filter(pk=inter.pk).update(
                    created_at=now - timedelta(days=rng.randint(0, 14), hours=p_idx)
                )

        # 7. Seed initial Recommendation Logs across all 4 algorithm types
        algo_cycle = [
            RecommendationLog.ALGO_HYBRID,
            RecommendationLog.ALGO_CONTENT,
            RecommendationLog.ALGO_COLLABORATIVE,
            RecommendationLog.ALGO_TREND,
        ]
        for i in range(24):
            cust = customers[i % len(customers)]
            prod = in_stock_products[i % len(in_stock_products)]
            algo = algo_cycle[i % len(algo_cycle)]
            rec = RecommendationLog.objects.create(
                customer=cust,
                product=prod,
                algorithm_type=algo,
                score=round(0.65 + (i % 5) * 0.07, 4),
                is_sample=True,
            )
            RecommendationLog.objects.filter(pk=rec.pk).update(
                rec_date=now - timedelta(days=rng.randint(0, 10))
            )

        # 8. Seed Customer Reviews (classified via NLP sentiment model) across past 5 months
        sample_reviews = [
            (0, 5, 'Outstanding noise cancellation', 'Crystal clear audio performance, battery life lasts all week and builds feel flagship.'),
            (0, 4, 'Great studio sound', 'Very comfortable earcups for long workdays, though slightly warm after three hours.'),
            (1, 5, 'Seamless wireless pairing', 'Instant Bluetooth connection and punchy soundstage, super compact charging case.'),
            (1, 2, 'Frequent Bluetooth dropouts', 'Bluetooth keeps disconnecting during calls and microphone sounds muffled outdoors.'),
            (2, 5, 'Room-filling clarity', 'Rich balanced acoustics and easy Wi-Fi multi-room setup in two minutes.'),
            (3, 5, 'Clean desktop audio upgrade', 'Aluminum chassis feels solid and balanced output drives studio headphones effortlessly.'),
            (4, 3, 'Decent portable speaker', 'Good sound for casual podcasts, average bass and battery life is just moderate.'),
            (5, 2, 'Background static noise', 'Muffled vocal tone at low gain and USB port feels slightly loose out of the box.'),
            (6, 5, 'Best tactile keyboard', 'Hot-swappable switches feel incredible for coding and wireless latency is zero.'),
            (6, 5, 'Solid CNC aluminum frame', 'Premium PBT keycaps, super reliable multi-device switching, worth every penny.'),
            (7, 4, 'Ergonomic daily driver', 'Smooth electromagnetic scroll wheel boosts productivity, very comfortable grip.'),
            (8, 5, 'Color accurate 4K panel', 'Sharp IPS display with 90W USB-C power delivery cleaned up my entire desk.'),
            (8, 2, 'Stand lacks adjustment', 'Arrived with minor bezel scratch and slight backlight bleed in dark rooms.'),
            (9, 5, 'Blazing creator laptop', 'OLED screen is gorgeous and magnesium body stays whisper quiet under heavy builds.'),
            (10, 4, 'Reliable workstation hub', 'Supports dual 4K monitors smoothly, gets slightly warm under full 90W load.'),
            (12, 5, 'Zero glare desk lighting', 'Minimalist design and auto-dimming sensor protects my eyes during late coding.'),
            (13, 2, 'Noisy fan at high speed', 'Purifies air quickly but fan noise is loud on turbo and companion app crashes often.'),
            (14, 3, 'Okay smart thermostat', 'Works as intended once installed, though Wi-Fi setup took longer than expected.'),
            (15, 5, 'Precision pour-over kettle', 'Fast thermal PID control and balanced gooseneck flow, looks sleek on counter.'),
            (17, 5, 'Stunning mirrorless colors', 'Sharp prime lens, fast autofocus, and film simulations produce gorgeous shots.'),
            (18, 5, 'Incredible f/1.4 bokeh', 'Weather-sealed optics are razor sharp wide open for street portraits.'),
            (19, 3, 'Lightweight travel tripod', 'Compact and sturdy enough for mirrorless bodies, ball head feels a bit stiff.'),
            (21, 2, 'Gimbal motor vibration', 'App pairing fails to sync reliably and battery drains faster than advertised.'),
            (22, 5, 'Accurate GPS smartwatch', 'Sapphire screen is scratch-free and 10-day battery easily handles marathon training.'),
            (22, 2, 'Overpriced strap buckle', 'Heart rate tracking is okay, but feels overpriced and watch strap is uncomfortable.'),
            (23, 3, 'Sleek health ring', 'Comfortable titanium finish, sleep insights are decent though sync takes a while.'),
            (25, 5, 'Great open-ear running fit', 'IP68 waterproofing works flawlessly in heavy rain with clear awareness.'),
            (27, 5, 'Ideal commuter daypack', 'Weatherproof ballistic nylon, smart laptop vault, and durable zippers.'),
            (28, 5, 'Compact 140W GaN brick', 'Charges my ultrabook and phone simultaneously at full speed without overheating.'),
            (28, 2, 'Loose folding prongs', 'Charging port became loose after two weeks and runs warm on dual USB-C load.'),
            (29, 4, 'Handy tech pouch', 'Full-grain leather looks classy and organizes SSDs and cables neatly.'),
            (31, 5, 'Sharp polarized frames', 'Lightweight Japanese acetate feels premium with zero glare while driving.'),
        ]
        for idx, (prod_idx, rating, title, comment) in enumerate(sample_reviews):
            prod = products[prod_idx]
            cust = customers[idx % len(customers)]
            nlp = classify_review_sentiment(f'{title} {comment}', rating=rating)
            rev = ProductReview.objects.create(
                product=prod,
                customer=cust,
                rating=rating,
                title=title,
                comment=comment,
                sentiment_label=nlp['sentiment_label'],
                sentiment_score=nlp['sentiment_score'],
                confidence=nlp['confidence'],
                key_phrases=nlp['key_phrases'],
                is_sample=True,
            )
            ProductReview.objects.filter(pk=rev.pk).update(
                created_at=now - timedelta(days=rng.randint(1, 140))
            )

        # 9. Generate initial ML Demand Forecasts from historical orders
        forecasts = generate_and_store_forecasts()

        self.stdout.write(self.style.SUCCESS(
            f'Seeded: {Category.objects.count()} categories, '
            f'{Product.objects.count()} products, '
            f'{Customer.objects.count()} customers, '
            f'{Order.objects.count()} orders, '
            f'{Payment.objects.count()} payments, '
            f'{ProductInteraction.objects.count()} interactions, '
            f'{RecommendationLog.objects.count()} recommendation logs, '
            f'{ProductReview.objects.count()} reviews, '
            f'{len(forecasts)} demand forecasts.'
        ))
        self.stdout.write(self.style.SUCCESS(
            'Demo Admin: admin@smartecom.demo / AdminPassword123! | '
            'Demo Manager: manager@smartecom.demo / ManagerPass123! | '
            'Demo Customer: customer@smartecom.demo / CustomerPass123!'
        ))
