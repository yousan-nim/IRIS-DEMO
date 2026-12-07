# IRIS DEMO

ระบบสินค้าและใบเสนอราคาที่พัฒนาด้วย Next.js, Supabase และ OpenAI

## เริ่มต้นใช้งาน

ต้องใช้ Node.js 20 ขึ้นไป จากนั้นติดตั้ง dependencies และเริ่ม development server:

```bash
npm install
npm run dev
```

เปิด [http://localhost:3000](http://localhost:3000)

## Environment variables

คัดลอกไฟล์ตัวอย่างเป็น `.env.local` แล้วแทนค่าตัวอย่างด้วยค่าจริง:

```bash
cp .env.example .env.local
```

- `NEXT_PUBLIC_SUPABASE_URL` — Project URL จาก Supabase
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — publishable key สำหรับ client และ session พนักงาน
- `SUPABASE_SECRET_KEY` — secret key สำหรับ Route Handler ฝั่ง server เท่านั้น
- `OPENAI_API_KEY` — API key สำหรับเรียก OpenAI ฝั่ง server เท่านั้น
- `OPENAI_MODEL` — model ID ที่ Route Handler จะเรียกใช้

อย่า commit `.env`, `.env.local` หรือ secret key ขึ้น Git ไฟล์ `.env.example`
มีไว้บอกเฉพาะชื่อตัวแปรและรูปแบบค่าเท่านั้น

## คำสั่งตรวจคุณภาพ

```bash
npm run lint
npm run typecheck
npm run build
```

## ขอบเขตสิทธิ์ข้อมูล

- การอ่านสินค้าและใบเสนอราคาใช้ publishable key ร่วมกับ session ของพนักงาน
- พนักงานต้องมีชื่ออยู่ใน `staff_members` เพื่อผ่าน RLS ที่กำหนดใน `database.sql`
- การสร้างหรือแก้ไขใบเสนอราคาต้องตรวจสิทธิ์พนักงานก่อนใช้ `SUPABASE_SECRET_KEY`
- ห้ามส่ง `SUPABASE_SECRET_KEY` หรือ `OPENAI_API_KEY` ไปยัง Client Component
