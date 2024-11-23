import fs from 'fs';
import path from 'path';

export class Logger {
  private static logFilePath: string = path.resolve('logs', 'application.log');

  // Ensures the logs directory exists
  private static ensureLogDirectory() {
    const logDir = path.dirname(Logger.logFilePath);
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
  }

  private static writeToFile(message: string) {
    Logger.ensureLogDirectory();
    const timestamp = new Date().toISOString();
    const logMessage = `${timestamp} - ${message}\n`;

    fs.appendFile(Logger.logFilePath, logMessage, (err) => {
      if (err) {
        console.error('Error writing log to file:', err);
      }
    });
  }

  public static info(message: string) {
    const formattedMessage = `[INFO] ${message}`;
    console.log(formattedMessage);
    Logger.writeToFile(formattedMessage);
  }

  public static warn(message: string) {
    const formattedMessage = `[WARN] ${message}`;
    console.warn(formattedMessage);
    Logger.writeToFile(formattedMessage);
  }

  public static error(message: string) {
    const formattedMessage = `[ERROR] ${message}`;
    console.error(formattedMessage);
    Logger.writeToFile(formattedMessage);
  }

  public static debug(message: string) {
    const formattedMessage = `[DEBUG] ${message}`;
    if (process.env.NODE_ENV === 'development') {
      console.debug(formattedMessage);
    }
    Logger.writeToFile(formattedMessage);
  }
}

export default Logger;
