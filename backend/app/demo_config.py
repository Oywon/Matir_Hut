DEMO_ACCOUNTS = {
    "farmer": "+8801700000001",
    "buyer": "+8801700000002",
    "moderator": "+8801700000003",
    "authority": "+8801700000004",
    "admin": "+8801700000005",
}


def is_demo_account(user) -> bool:
    return user is not None and user.phone == DEMO_ACCOUNTS.get(user.role) and user.name == f"{user.role.title()} Demo"
