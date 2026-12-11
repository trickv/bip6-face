// Stub. An earlier build's ping test could be left running, waiting for a
// phone reply that never came; the system may relaunch a running service
// after an app update. This one just exits.
import { exit } from '@zos/app-service'

AppService({
  onInit() {
    try {
      exit()
    } catch (e) {}
  },
  onDestroy() {}
})
