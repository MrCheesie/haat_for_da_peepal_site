import subprocess
import time

while True:
    try:
        subprocess.run(
            [
                "python3",
                "python_auto_email.py"
            ],
            check=False
        )

        time.sleep(60 * 5)  # wait 5 minutes
    except subprocess.SubprocessError:
        print("Could not execute program")
    except KeyboardInterrupt:
        print("stopping")
        break
