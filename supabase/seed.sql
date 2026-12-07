begin;

insert into public.products (
    sku,
    name,
    search_keywords,
    price_per_carton,
    stock_cartons,
    stock_checked_at,
    is_active
)
values
    (
        'IRIS-WATER-001',
        'น้ำแร่ธรรมชาติ 600 มล. x 24 ขวด',
        'น้ำดื่ม น้ำแร่ mineral water drinking water 600ml 24 bottles',
        180.00,
        120,
        now(),
        true
    ),
    (
        'IRIS-TEA-001',
        'ชาเขียวมะลิพร้อมดื่ม 350 มล. x 24 ขวด',
        'ชา ชาเขียว ชามะลิ jasmine green tea ready to drink 350ml 24 bottles',
        420.00,
        48,
        now(),
        true
    ),
    (
        'IRIS-COFFEE-001',
        'กาแฟสกัดเย็นไม่เติมน้ำตาล 250 มล. x 12 ขวด',
        'กาแฟ กาแฟดำ โคลด์บรู cold brew black coffee sugar free 250ml 12 bottles',
        720.00,
        18,
        now(),
        true
    ),
    (
        'IRIS-JUICE-001',
        'น้ำส้มแท้ 100% 1 ลิตร x 12 กล่อง',
        'น้ำผลไม้ น้ำส้ม ส้มแท้ orange juice fruit juice 100 percent 1l 12 cartons',
        960.00,
        0,
        now(),
        true
    ),
    (
        'IRIS-SNACK-001',
        'สาหร่ายทอดกรอบรสดั้งเดิม 25 กรัม x 24 ซอง',
        'ขนม สาหร่าย ของทานเล่น seaweed snack crispy original 25g 24 packs discontinued',
        480.00,
        12,
        now(),
        false
    )
on conflict (lower(sku)) do update
set name = excluded.name,
    search_keywords = excluded.search_keywords,
    price_per_carton = excluded.price_per_carton,
    stock_cartons = excluded.stock_cartons,
    stock_checked_at = excluded.stock_checked_at,
    is_active = excluded.is_active;

commit;
