# add_missing_columns.py
import sqlite3

def add_missing_columns():
    conn = sqlite3.connect('gene_nutrient.db')
    cursor = conn.cursor()
    
    # Check existing columns
    cursor.execute("PRAGMA table_info(users)")
    columns = [col[1] for col in cursor.fetchall()]
    
    print("Existing columns:", columns)
    
    # Add missing columns
    if 'is_verified' not in columns:
        cursor.execute("ALTER TABLE users ADD COLUMN is_verified INTEGER DEFAULT 0")
        print("✅ Added is_verified column")
    
    if 'otp_code' not in columns:
        cursor.execute("ALTER TABLE users ADD COLUMN otp_code VARCHAR")
        print("✅ Added otp_code column")
    
    if 'otp_expiry' not in columns:
        cursor.execute("ALTER TABLE users ADD COLUMN otp_expiry DATETIME")
        print("✅ Added otp_expiry column")
    
    conn.commit()
    conn.close()
    print("\n✅ Database migration completed!")

if __name__ == "__main__":
    add_missing_columns()