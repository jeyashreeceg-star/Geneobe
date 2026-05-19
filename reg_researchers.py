# fix_enum_case.py
import sqlite3

def fix_enum_case():
    conn = sqlite3.connect('gene_nutrient.db')
    cursor = conn.cursor()
    
    # Update all roles to uppercase
    cursor.execute("UPDATE users SET role = 'RESEARCHER' WHERE role = 'researcher'")
    cursor.execute("UPDATE users SET role = 'DOCTOR' WHERE role = 'doctor'")
    cursor.execute("UPDATE users SET role = 'ADMIN' WHERE role = 'admin'")
    
    conn.commit()
    
    # Verify changes
    cursor.execute("SELECT id, email, role FROM users")
    users = cursor.fetchall()
    print("Updated users:")
    for user in users:
        print(f"  ID: {user[0]}, Email: {user[1]}, Role: {user[2]}")
    
    conn.close()

if __name__ == "__main__":
    fix_enum_case()