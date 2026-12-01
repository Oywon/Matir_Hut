"""One-shot notification delivery command for schedulers and n8n workflows."""

import json

from app.services.notifications import dispatch_pending_notifications


if __name__ == "__main__":
    print(json.dumps(dispatch_pending_notifications(), sort_keys=True))
