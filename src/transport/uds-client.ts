import net from "node:net";

export class UDSClient {
  private socket: net.Socket | null = null;

  constructor(private socketPath: string) {}

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = net.createConnection(this.socketPath, () => resolve());
      this.socket.on("error", reject);
    });
  }

  async call(method: string, params: Record<string, unknown>): Promise<unknown> {
    // For MVP: use HTTP to daemon instead of raw UDS
    const response = await fetch(`http://127.0.0.1:9800/health`);
    return response.json();
  }

  disconnect(): void {
    this.socket?.destroy();
    this.socket = null;
  }
}
