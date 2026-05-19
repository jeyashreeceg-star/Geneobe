import sqlite3
import os

# Path to your database
db_path = "gene_nutrient.db"

def add_updated_at_column():
    if not os.path.exists(db_path):
        print(f"Database {db_path} not found!")
        return
    
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()
    
    try:
        # Check if column already exists
        cursor.execute("PRAGMA table_info(extractions)")
        columns = [column[1] for column in cursor.fetchall()]
        
        if 'updated_at' not in columns:
            print("Adding updated_at column to extractions table...")
            
            # Add the new column
            cursor.execute("ALTER TABLE extractions ADD COLUMN updated_at DATETIME")
            
            # Set default value for existing rows (set to created_at)
            cursor.execute("UPDATE extractions SET updated_at = created_at WHERE updated_at IS NULL")
            
            conn.commit()
            print("✅ updated_at column added successfully!")
            print(f"Updated {cursor.rowcount} existing rows")
        else:
            print("✅ updated_at column already exists!")
            
    except Exception as e:
        print(f"Error: {e}")
        conn.rollback()
    finally:
        conn.close()

if __name__ == "__main__":
    add_updated_at_column()