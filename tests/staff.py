from uuid import uuid4


def create_operator(call, client, base):
    login, password = uuid4().hex, uuid4().hex
    user = call("POST", "/organizations/members", json={"name": "Stock worker", "staffCode": login})
    client.post(base + "/staff/activate", json={"staffCode": login, "code": user["code"], "password": password}, timeout=10).raise_for_status()
    client.post(base + "/auth/sign-in/email", headers={"Origin": base.removesuffix("/api")}, json={"email": login + "@staff.invalid", "password": password}, timeout=10).raise_for_status()
    return user
