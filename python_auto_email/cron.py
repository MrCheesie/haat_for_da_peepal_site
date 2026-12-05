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

        time.sleep(60)  # wait one minute
    except subprocess.SubprocessError:
        print("Could not execute program")
    except KeyboardInterrupt:
        print("stopping")
        break
