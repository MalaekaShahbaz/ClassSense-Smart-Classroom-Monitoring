
"""
ClassSense SQLite database schema upgrade.

Adds monitoring and incident fields without
deleting existing rooms or measurement history.
"""

import sqlite3

from pathlib import Path
from contextlib import closing
from datetime import datetime, timezone

from sqlalchemy import inspect, text

from backend.database import db
import backend.models


def upgrade_database():

    if db.engine.url.get_backend_name() != "sqlite":
        raise ValueError("This upgrade is designed for SQLite")

    db.create_all()

    required_columns = {
        "readings": {
            "threshold_snapshot": "JSON",
            "assessment": "JSON"
        },
        "alerts": {
            "breaches": "JSON",
            "active_breaches": "JSON",
            "resolved_at": "DATETIME"
        }
    }

    inspector = inspect(db.engine)

    missing = []

    for table, columns in required_columns.items():

        existing = {
            column["name"]
            for column in inspector.get_columns(table)
        }

        for name, column_type in columns.items():

            if name not in existing:

                missing.append(
                    (table, name, column_type)
                )

    if not missing:
        print("Database schema is already up to date.")
        return

    # Back up the existing database before upgrading.

    database_file = db.engine.url.database

    if database_file and database_file != ":memory:":

        database_path = Path(database_file)

        timestamp = datetime.now(timezone.utc).strftime(
            "%Y%m%d_%H%M%S_%f"
        )

        backup_path = database_path.with_name(
            f"classsense_backup_{timestamp}.db"
        )

        with closing(
            sqlite3.connect(str(database_path))
        ) as original:

            with closing(
                sqlite3.connect(str(backup_path))
            ) as backup:

                original.backup(backup)

        print("Database backup created:", backup_path.name)

    # Add missing columns.

    with db.engine.begin() as connection:

        for table, name, column_type in missing:

            connection.execute(
                text(
                    f'ALTER TABLE "{table}" '
                    f'ADD COLUMN "{name}" {column_type}'
                )
            )

            print(f"Added: {table}.{name}")

    print("DATABASE UPGRADE PASSED")