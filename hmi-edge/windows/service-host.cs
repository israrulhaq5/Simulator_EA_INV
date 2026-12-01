using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.ServiceProcess;
using System.Text;
using System.Threading;

internal sealed class AutomatrixHmiEdgeService : ServiceBase
{
    private readonly string pythonPath;
    private readonly string appPath;
    private readonly string environmentPath;
    private readonly string logDirectory;
    private readonly ManualResetEvent stopEvent = new ManualResetEvent(false);
    private readonly object processLock = new object();
    private readonly object logLock = new object();
    private Process child;
    private Thread worker;

    public AutomatrixHmiEdgeService(string[] args)
    {
        if (args == null || args.Length != 4)
            throw new ArgumentException("Expected Python executable, app.py, service environment file and log directory.");
        pythonPath = args[0];
        appPath = args[1];
        environmentPath = args[2];
        logDirectory = args[3];
        ServiceName = "AutomatrixHmiEdge";
        DisplayName = "Automatrix HMI Edge Historian";
        CanStop = true;
        CanShutdown = true;
        AutoLog = false;
    }

    protected override void OnStart(string[] args)
    {
        Directory.CreateDirectory(logDirectory);
        Log("Windows service started; launching the Python historian worker.");
        worker = new Thread(RunWorker);
        worker.IsBackground = true;
        worker.Name = "Automatrix HMI Edge Python supervisor";
        worker.Start();
    }

    private void RunWorker()
    {
        while (!stopEvent.WaitOne(0))
        {
            Process current = null;
            try
            {
                ProcessStartInfo start = new ProcessStartInfo();
                start.FileName = pythonPath;
                start.Arguments = "-u \"" + appPath.Replace("\"", "\\\"") + "\"";
                start.WorkingDirectory = Path.GetDirectoryName(appPath);
                start.UseShellExecute = false;
                start.CreateNoWindow = true;
                start.WindowStyle = ProcessWindowStyle.Hidden;
                start.RedirectStandardOutput = true;
                start.RedirectStandardError = true;

                foreach (string line in File.ReadAllLines(environmentPath, Encoding.UTF8))
                {
                    string trimmed = line.Trim();
                    if (trimmed.Length == 0 || trimmed.StartsWith("#"))
                        continue;
                    int separator = trimmed.IndexOf('=');
                    if (separator <= 0)
                        continue;
                    string key = trimmed.Substring(0, separator).Trim();
                    string value = trimmed.Substring(separator + 1).Trim();
                    if (key.Length > 0)
                        start.EnvironmentVariables[key] = value;
                }

                current = new Process();
                current.StartInfo = start;
                lock (processLock)
                    child = current;

                if (!current.Start())
                    throw new InvalidOperationException("Python worker process did not start.");
                if (stopEvent.WaitOne(0))
                {
                    current.Kill();
                    current.WaitForExit();
                    continue;
                }

                Log("Python worker process started.");
                Thread stdout = new Thread(delegate() { Pump(current.StandardOutput, "OUT"); });
                Thread stderr = new Thread(delegate() { Pump(current.StandardError, "ERR"); });
                stdout.IsBackground = true;
                stderr.IsBackground = true;
                stdout.Start();
                stderr.Start();

                DateTime healthGraceUntil = DateTime.UtcNow.AddSeconds(45);
                while (!stopEvent.WaitOne(0))
                {
                    if (current.WaitForExit(15000))
                        break;
                    if (DateTime.UtcNow >= healthGraceUntil && !IsApplicationHealthy())
                    {
                        Log("Python worker health probe failed; terminating it for automatic restart.");
                        try
                        {
                            if (!current.HasExited)
                                current.Kill();
                            current.WaitForExit(10000);
                        }
                        catch
                        {
                        }
                        break;
                    }
                }
                stdout.Join();
                stderr.Join();
                Log("Python worker exited with code " + current.ExitCode + ".");
            }
            catch (Exception ex)
            {
                Log("Python worker supervisor error: " + ex.GetType().Name + ": " + ex.Message);
            }
            finally
            {
                if (current != null)
                {
                    lock (processLock)
                    {
                        if (Object.ReferenceEquals(child, current))
                            child = null;
                    }
                    current.Dispose();
                }
            }

            if (!stopEvent.WaitOne(3000))
                Log("Restarting Python worker after the configured recovery delay.");
        }
    }

    private bool IsApplicationHealthy()
    {
        if (!HttpEndpointHealthy("http://127.0.0.1:18080/api/health"))
            return false;
        if (!HttpEndpointHealthy("http://127.0.0.1:8082/api/health"))
            return false;
        try
        {
            using (TcpClient client = new TcpClient())
            {
                client.Connect("127.0.0.1", 8081);
                return client.Connected;
            }
        }
        catch
        {
            return false;
        }
    }

    private bool HttpEndpointHealthy(string url)
    {
        try
        {
            HttpWebRequest request = (HttpWebRequest)WebRequest.Create(url);
            request.Method = "GET";
            request.Timeout = 3000;
            request.ReadWriteTimeout = 3000;
            using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                return response.StatusCode == HttpStatusCode.OK;
        }
        catch
        {
            return false;
        }
    }

    private void Pump(StreamReader reader, string channel)
    {
        try
        {
            string line;
            while ((line = reader.ReadLine()) != null)
                Log("[" + channel + "] " + line);
        }
        catch (ObjectDisposedException)
        {
        }
        catch (IOException ex)
        {
            Log("[" + channel + "] stream closed: " + ex.Message);
        }
    }

    private void Log(string message)
    {
        lock (logLock)
        {
            try
            {
                Directory.CreateDirectory(logDirectory);
                string path = Path.Combine(logDirectory, "service.log");
                const long maximumBytes = 5 * 1024 * 1024;
                if (File.Exists(path) && new FileInfo(path).Length >= maximumBytes)
                {
                    for (int index = 4; index >= 1; index--)
                    {
                        string source = index == 1 ? path : path + "." + (index - 1);
                        string destination = path + "." + index;
                        if (File.Exists(destination))
                            File.Delete(destination);
                        if (File.Exists(source))
                            File.Move(source, destination);
                    }
                }
                File.AppendAllText(
                    path,
                    DateTime.UtcNow.ToString("o") + " " + message + Environment.NewLine,
                    new UTF8Encoding(false)
                );
            }
            catch
            {
                // Logging must not terminate the service supervisor.
            }
        }
    }

    protected override void OnStop()
    {
        stopEvent.Set();
        Process active = null;
        lock (processLock)
            active = child;

        if (active != null)
        {
            try
            {
                if (!active.HasExited)
                    active.Kill();
                active.WaitForExit(10000);
            }
            catch
            {
            }
        }

        if (worker != null && !worker.Join(15000))
            Log("Python worker did not stop within 15 seconds.");
        Log("Windows service stopped.");
    }

    protected override void OnShutdown()
    {
        OnStop();
    }

    public static void Main(string[] args)
    {
        ServiceBase.Run(new AutomatrixHmiEdgeService(args));
    }
}
