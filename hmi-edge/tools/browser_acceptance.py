import os, tempfile, subprocess, time, json, urllib.request, pathlib, socket, sys
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
workspace=tempfile.TemporaryDirectory(prefix='hmi-edge-browser-')
preview_dir=pathlib.Path(os.environ.get('HMI_EDGE_PREVIEW_DIR') or pathlib.Path(workspace.name)/'preview')
preview_dir.mkdir(parents=True,exist_ok=True)
with socket.socket() as sock:
 sock.bind(('127.0.0.1',0)); port=sock.getsockname()[1]
env=dict(os.environ,AUTOMATRIX_DATA_DIR=str(pathlib.Path(workspace.name)/'data'),AUTOMATRIX_PORT=str(port),AUTOMATRIX_BIND='127.0.0.1',PYTHONUNBUFFERED='1')
log=open(preview_dir/'server.log','w'); server=subprocess.Popen([sys.executable,'app.py'],cwd=root,env=env,stdout=log,stderr=log)
url='http://127.0.0.1:'+str(port)
def api(path,body=None,headers=None):
 req=urllib.request.Request(url+path,data=None if body is None else json.dumps(body).encode(),headers={'Content-Type':'application/json',**(headers or {})});return json.load(urllib.request.urlopen(req,timeout=5))
try:
 for i in range(50):
  try: api('/api/health');break
  except Exception:
   if server.poll() is not None: raise RuntimeError('Isolated demo server exited; inspect server.log')
   time.sleep(.1)
 else: raise RuntimeError('Isolated demo server did not become healthy')
 api('/api/poll',{})
 with sync_playwright() as p:
  browser=p.chromium.launch(**({'executable_path':os.environ['CHROMIUM_EXECUTABLE']} if os.environ.get('CHROMIUM_EXECUTABLE') else {}));page=browser.new_page(viewport={'width':1440,'height':1000},accept_downloads=True,locale='en-US');errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(url);page.wait_for_function("document.getElementById('summaryPower').textContent.includes('kW') && document.getElementById('summaryPower').textContent.trim() !== '— kW'");page.wait_for_function("document.getElementById('flowRangeText').textContent.includes('bucket averages')"); print('PASS desktop overview and live chart')
  page.screenshot(path=str(preview_dir/'dashboard.png'),full_page=True)
  page.locator('[data-nav=trends]').click();page.wait_for_function("document.getElementById('trendAvg').textContent !== '—'");page.select_option('#trendRange','90d');page.select_option('#trendStyle','bar');page.click('#refreshTrend');page.wait_for_function("document.getElementById('trendExport').href.includes('90d')");print('PASS trend navigation, 90d range and column chart')
  with page.expect_download() as d:page.click('#trendExport')
  assert d.value.suggested_filename.endswith('.csv');print('PASS CSV export')
  page.locator('[data-nav=analytics]').click();page.wait_for_function("Number(document.getElementById('analysisCount').textContent)>0");assert '100' in page.locator('#qualityScore').inner_text();print('PASS analytics and quality summary')
  page.locator('[data-nav=history]').click();page.wait_for_selector('#historyRows tr');print('PASS historian table')
  page.locator('[data-nav=configuration]').click();page.select_option('#cfgMode','hmi_push');page.fill('#cfgToken','test-only-hmi-token-12345');page.fill('#cfgStale','5');page.click('#configForm button[type=submit]');page.wait_for_function("document.getElementById('configMessage').textContent === 'Configuration saved.'");print('PASS configuration save')
  payload={'timestamp':time.time(),'site':'Browser bench','source':'haiwell-hmi','quality':'good','values':{'load_power':{'value':31.25,'unit':'kW','label':'Load'},'voltage':{'value':233.4,'unit':'V','label':'Voltage'}}}
  result=api('/api/ingest',payload,{'X-API-Key':'test-only-hmi-token-12345'});assert result['accepted'];page.locator('[data-nav=overview]').click();page.wait_for_function("document.getElementById('summaryPower').textContent.includes('31.25')",timeout=12000);print('PASS simulated HMI Push live display')
  page.wait_for_function("document.getElementById('connectionBadge').textContent.includes('stale') && document.getElementById('summaryPower').textContent.trim() === '—'",timeout=17000);print('PASS stale readings removed')
  page.set_viewport_size({'width':390,'height':844});page.reload();page.wait_for_timeout(1000);assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth');page.screenshot(path=str(preview_dir/'mobile.png'),full_page=True);print('PASS mobile viewport no horizontal overflow')
  assert not errors, errors;print('PASS no browser JavaScript errors');browser.close()
finally:
 if server.poll() is None:
  server.terminate()
  try: server.wait(timeout=5)
  except subprocess.TimeoutExpired: server.kill();server.wait(timeout=5)
 log.close();workspace.cleanup()
