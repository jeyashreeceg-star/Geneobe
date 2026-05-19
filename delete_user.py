import sqlite3

def delete_user_by_email():
    email = "maryjohntest2@gmail.com"
    
    conn = sqlite3.connect('gene_nutrient.db')
    cursor = conn.cursor()
    
    # First check if user exists
    cursor.execute("SELECT id, email, full_name, role FROM users WHERE email = ?", (email,))
    user = cursor.fetchone()
    
    if user:
        print(f"Found user: ID={user[0]}, Email={user[1]}, Name={user[2]}, Role={user[3]}")
        
        # Delete the user
        cursor.execute("DELETE FROM users WHERE email = ?", (email,))
        conn.commit()
        
        print(f"✅ Successfully deleted {email}")
    else:
        print(f"❌ No user found with email: {email}")
    
    # Show remaining users with similar emails
    cursor.execute("SELECT id, email, role FROM users WHERE email LIKE '%vennila%' OR email LIKE '%test%'")
    remaining = cursor.fetchall()
    if remaining:
        print("\nSimilar users still in database:")
        for user in remaining:
            print(f"  ID: {user[0]}, Email: {user[1]}, Role: {user[2]}")
    
    conn.close()

if __name__ == "__main__":
    delete_user_by_email()