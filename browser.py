"""Run the same interaction tests on a staged project subpath and the published site."""
import argparse
import subprocess
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
import tempfile
from threading import Thread
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from release import WEB, ROOT, get


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def check(browser,url,w,h,out):
    errors=[]
    seen=set()

    def open_page():
        page=browser.new_page(viewport=dict(width=w,height=h),has_touch=w<=390)
        page.set_default_timeout(10000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type in ('warning','error') else None)
        page.on('requestfailed',lambda r:errors.append(r.url) if r.failure!='net::ERR_ABORTED' else None)
        page.on('response',lambda r:seen.add(r.url) if r.ok or r.status==304 else errors.append(str(r.status)))
        return page,page.locator

    page,L=open_page()

    def click(id):
        L('#'+id).click()

    def layout():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not errors,errors

    def ready():
        expect(L('#flag')).to_contain_text('Limit exceeded',timeout=15000)
        expect(L('#interval')).to_contain_text('3.6055')
        expect(L('#pick')).to_have_value('3')
        expect(L('#csv')).to_be_enabled()
        expect(L('#draw svg')).to_be_visible()
        layout()

    def download(id):
        with page.expect_download() as d:
            L('#'+id).press('Enter') if id=="job" and w!=768 else click(id)
        return d.value.path().read_bytes()

    def verify():
        page.wait_for_timeout(350)
        with tempfile.TemporaryDirectory() as tmp:
            j=Path(tmp)/'job.json'
            f=Path(tmp)/'plan.json'
            j.write_bytes(download('job'))
            f.write_bytes(download('report'))
            subprocess.run([sys.executable,'-I','-B',str(ROOT/'certify.py'),str(j),str(f)],check=True,stdout=subprocess.PIPE)
            assert download('csv')==subprocess.check_output(['node',str(ROOT/'cli.mjs'),'csv',str(j)])
            return json.loads(f.read_bytes())['result']

    page.goto(url,wait_until='networkidle')
    ready()
    page.screenshot(path=out/f'en-{w}.png',full_page=True)
    if w<=390:
        L('#lang').tap()
    else:
        click('lang')
    expect(L('h1')).to_contain_text('轨迹')
    layout()
    page.mouse.move(0,0)
    page.wait_for_timeout(250)
    page.screenshot(path=out/f'zh-{w}.png',full_page=True)
    assert verify()['status']=='fail'
    click('help')
    expect(L('#guide')).to_be_visible()
    page.keyboard.press('Escape')
    L('#omit').press('Enter')
    expect(L('#flag')).to_contain_text('可行')
    reduced=verify()
    assert reduced['upper']==3000000 and len(reduced['points'])==7
    click('lang')
    expect(L('#count')).to_contain_text('omitted')
    click('omit')
    L('#pick').select_option('2')
    expect(L('#effect')).to_contain_text('Limit exceeded')
    click('next')
    L('#cap').fill('3.7')
    expect(L('#csv')).to_be_disabled()
    L('#cap').press('Enter')
    expect(L('#flag')).to_contain_text('Feasible')
    assert len(verify()['points'])==8
    L('#cap').fill('-1')
    L('#cap').press('Enter')
    expect(L('#capError')).to_contain_text('Invalid')
    expect(L('#report')).to_be_disabled()
    click('edit')
    L('#file').set_input_files(dict(name='bad.json',mimeType='application/json',buffer=b'{"cap":1,"cap":2}'))
    expect(L('#bad')).to_contain_text('JSON')
    expect(L('#apply')).to_be_disabled()
    L('#data').fill('1,0,0,0\n1,1,1,1')
    click('apply')
    expect(L('#bad')).to_contain_text('#2')
    L('#file').set_input_files(str(ROOT/'examples/edge.json'))
    expect(L('#newCap')).to_have_value('1')
    click('apply')
    expect(L('#flag')).to_contain_text('Unresolved')
    expect(L('#omit')).to_be_disabled()
    assert verify()['status']=='open'
    layout()
    click('edit')
    L('#data').fill('\n'.join(f'{i},{i*3},100000,0' for i in range(200)))
    L('#newCap').fill('3')
    click('apply')
    expect(L('#interval')).to_have_text('3')
    expect(L('#strip button')).to_have_count(200)
    L('#pick').select_option('199')
    expect(L('#next')).to_be_disabled()
    layout()
    click('reset')
    ready()
    page.reload(wait_until='networkidle')
    ready()
    assert all(url+f in seen for f in WEB if f not in ('.nojekyll','LICENSE','index.html'))
    assert all(u.startswith(url) for u in seen),seen
    assert not errors,errors
    page.close()
    print('PASS',w,h,'EN ZH, omission, keyboard, independent certificates, CSV, CLI parity, invalid, open, 200 fixes, reload, console',flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('output',type=Path)
    ap.add_argument('--live',action='store_true')
    args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        if args.live:
            url='https://loaff123.github.io/fixstride/'
        else:
            stage=Path(temp)/'fixstride'
            stage.mkdir()
            for f in WEB:
                (stage/f).parent.mkdir(exist_ok=True,parents=True)
                shutil.copyfile(ROOT/f,stage/f)
            srv=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:Quiet(*a,directory=temp))
            Thread(target=srv.serve_forever,daemon=True).start()
            url=f'http://127.0.0.1:{srv.server_port}/fixstride/'
        for f in WEB:
            if f!='.nojekyll':
                with urlopen(url+('' if f=='index.html' else f),timeout=25) as r:
                    assert r.read()==get(f),f
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        if not args.live:
            p=browser.new_page()
            p.route('**/examples/bend.json',lambda route:route.fulfill(status=200,body='broken'))
            p.goto(url)
            expect(p.locator("#error")).to_contain_text("Demo unavailable")
            expect(p.locator('#reset')).to_be_disabled()

            p.unroute('**/examples/bend.json')
            p.reload()
            expect(p.locator('#flag')).to_contain_text('Limit exceeded')
            p.close()
        print(url,browser.version,flush=True)
        for w,h in [(1366,900),(390,844),(320,720),(768,1024)]:
            check(browser,url,w,h,args.output)
        browser.close()
        if not args.live:
            srv.shutdown()
            srv.server_close()


if __name__=='__main__':
    main()
