# SignPen 공유 VM 운영

기존 [공용 Caddy](shared-caddy.md)를 사용하는 Ubuntu Azure VM 전용이다. 이미 경로를 전환했다면 Caddy 교체 스크립트를 다시 실행하지 않는다. SignPen 설치기는 Meetly 컨테이너, 배포 타이머, DB와 프록시 설정을 변경하지 않는다. Meetly DB 백업은 별도의 운영 작업이다.

## 설치

- Docker Engine의 CPU, 메모리, 스왑 제한과 Python 3, curl, systemd, zram 모듈 및 zramctl이 필요하다. 로컬 3101은 비워 둔다. 기존 SignPen은 `inky-check`로 실행하며, 127.0.0.1의 3100에서 컨테이너 8080으로 연결한다.
- `main`의 CI와 GHCR 게시 성공을 확인한다. 공개 저장소와 공개 패키지에 읽기 전용으로 접근한다. SSH 포트를 추가하거나 별도 토큰을 저장하지 않는다.
- 검토한 커밋의 `deploy/vm.py` 파일과 SHA-256을 대조한다. root 소유 복사본에서 실행한다. 자동 배포는 웹 이미지만 교체한다. 운영 스크립트와 유닛 변경은 다시 설치해야 한다.

```bash
sudo install -m 600 deploy/vm.py /root/signpen-vm.py
sudo python3 -I /root/signpen-vm.py monitor
sudo python3 -I /root/signpen-vm.py install
sudo systemctl start signpen-deploy.service
sudo systemctl start signpen-monitor.service
sudo journalctl -u signpen-deploy -u signpen-monitor -u signpen-zram -n 25 --no-pager
systemctl list-timers --all 'signpen-*'
swapon --show
```

설치 시 기존 스왑이나 zram 장치가 없으면 256MiB zram을 추가한다. 압축률과 CPU 부하에 따라 효과가 다르다. VM 재부팅 시 systemd가 다시 설정한다. OS 디스크에 스왑 파일을 쓰지 않는다. 가용 메모리가 192MiB 미만이거나 Docker 디스크 여유가 3GiB 미만이면 경보를 기록하고 새 배포를 보류한다. 메모리 부족이 반복되면 VM 크기 조정을 검토한다.

## 배포와 복구

1. 5분 간격으로 main 최신 SHA에 대한 ci.yml push 성공을 확인한다. PR과 실패한 빌드는 제외한다. Meetly 배포가 진행 중이면 다음 실행으로 미룬다.
2. 전체 SHA 태그의 이미지를 받아 revision 라벨을 대조한다. 이미지 ID를 고정해 127.0.0.1:3101에서 헬스체크와 한국어·영어 페이지, JS, CSS를 검증한다. 테스트와 본 서비스에 0.25 CPU, 64MiB, 프로세스 32개, 읽기 전용 파일 시스템과 로그 크기 제한을 적용한다.
3. 상태를 /var/lib/signpen/state.json에 기록하고 기존 컨테이너를 중지해 signpen-previous로 보관한다. 새 컨테이너를 같은 3100 포트에서 시작하는 동안 SignPen 접속이 잠시 끊길 수 있다. 두 HTTPS 경로를 확인한 뒤 DEPLOYED를 기록한다.
4. 전환 실패 시 이전 SignPen을 복구하고 해당 SHA의 재배포를 차단한다. 비정상 종료로 pending이 남으면 다음 실행에서 복구를 먼저 시도한다. 새 커밋이 검증을 통과하면 배포를 재개한다. 정상 배포 직전에는 두 세대 전의 관리 대상 컨테이너와 일치하는 SignPen 이미지 태그만 정리한다.

수동으로 직전 버전으로 되돌릴 때는 아래 명령을 사용한다. 보관 중인 이전 컨테이너가 필요하다.

```bash
sudo systemctl stop signpen-deploy.timer
sudo python3 -I /usr/local/lib/signpen/vm.py rollback
sudo python3 -I /usr/local/lib/signpen/vm.py monitor
sudo systemctl start signpen-deploy.timer
```

배포 서비스가 이미 실행 중이면 종료를 기다린 후 롤백한다. 자동 배포를 중단하려면 `sudo systemctl disable --now signpen-deploy.timer`를 사용한다. 모니터링은 별도로 유지된다. zram 설정을 해제할 때는 `sudo systemctl disable signpen-zram.service` 후 다음 계획된 재부팅에서 적용한다. 메모리가 부족한 VM에서 강제로 swapoff를 실행하지 않는다.

## 감시 범위

VM에서는 2분마다 공용 Caddy를 경유한 두 HTTPS 응답, 네 컨테이너의 실행·OOM·재시작 정책·헬스 상태, 메모리와 디스크를 검사한다. 실패하면 systemd 저널에 ALERT를 기록한다. GitHub Actions는 기본 15분 간격으로 두 공개 도메인을 확인한다. 외부 검사 실패 알림은 GitHub Actions 알림 설정을 따른다. 예약 실행은 지연될 수 있으며 공개 저장소는 장기 활동 중단 시 예약이 해제될 수 있다. 별도 문자나 메신저를 연결하지 않는다.

## 검증 및 참고

```bash
python3 deploy/test_vm.py
python3 deploy/vm.py public
# 아래는 3100과 3101이 비어 있는 독립된 CI 또는 개발 환경에서만 실행한다.
python3 deploy/check-vm.py inky:ci
```

[Azure Linux 스왑 권장 사항](https://learn.microsoft.com/en-us/troubleshoot/azure/virtual-machines/linux/create-swap-file-linux-vm) · [Linux zram](https://docs.kernel.org/admin-guide/blockdev/zram.html) · [Docker 리소스 제한](https://docs.docker.com/engine/containers/resource_constraints/) · [GitHub Actions 실행 조회](https://docs.github.com/en/rest/actions/workflow-runs#list-workflow-runs-for-a-workflow) · [공개 GHCR](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry) · [systemd 타이머](https://manpages.ubuntu.com/manpages/noble/en/man5/systemd.timer.5.html)

## AI 설정

배포 스크립트가 실제 서비스 컨테이너에만 설정 디렉터리를 읽기 전용으로 연결한다. 서버는 매 API 요청마다 설정을 다시 읽는다. `sudo nano /etc/signpen/ai/.env`로 기존 파일을 연다. AI를 켜려면 `OPENAI_API_KEY`만 설정하면 된다. 모델을 바꿀 때는 기존 키와 한도를 유지하고 `OPENAI_IMAGE_MODEL` 한 줄만 추가하거나 수정한다. 저장한 다음 요청부터 적용되며 재시작할 필요가 없다.

```dotenv
OPENAI_API_KEY=
OPENAI_IMAGE_MODEL=gpt-image-2.6-flare
CLIENT_DAILY_LIMIT=2
GLOBAL_DAILY_LIMIT=10
```

- 파일 권한은 0640, 소유자는 0:65532로 유지한다. 키를 로그, 셸 명령, 채팅, CI, 프런트엔드 환경변수에 넣지 않는다. 키를 비우면 다음 요청부터 꺼진다. 설정 후 AI 탭을 다시 열어 남은 횟수를 확인한다. 이 조회는 유료 API를 호출하지 않으며 키 유효성도 검사하지 않는다.
- 기본 모델은 `gpt-image-2.6-flare`다. 상세 표현을 비교하려면 `OPENAI_IMAGE_MODEL=gpt-image-2.6-sunburst`로 바꾼다. 값을 비우거나 해당 줄을 삭제하면 Flare로 돌아간다. [이미지 생성 가이드](https://developers.openai.com/api/docs/guides/image-generation)에서 모델별 특성과 비용을 확인한다.
- [서버 지원 목록](../api/images.go)에 없는 값은 한도 차감이나 외부 호출 전에 AI 기능을 끈다. 올바른 값으로 저장하면 다시 켜진다. 모델을 바꿔도 사용 횟수는 유지된다.
- 선택한 모델을 사용할 수 있는 결제 계정과 프로젝트 권한이 필요하다. 지역과 조직 인증 요건을 확인한다. [Images API](https://developers.openai.com/api/reference/resources/images/methods/generate)에 중간 품질 이미지 한 장을 요청한다. 한글 밑그림 옵션을 선택하면 같은 모델의 [이미지 편집 API](https://developers.openai.com/api/reference/resources/images/methods/edit/)를 한 번 호출한다. 제한된 키는 이미지 편집 권한도 확인한다. 입력 이미지 비용이 추가될 수 있다. 실패해도 서버가 예약한 횟수는 복구하지 않는다. 자동 재시도는 없다.
- 한국 자정에 한도를 갱신한다. 브라우저 저장소를 지우면 브라우저 한도는 우회할 수 있다. 전체 한도는 VM의 `/var/lib/signpen/quota/quota.json`에 유지되므로 삭제하지 않는다. 금액 상한이 아니므로 OpenAI 사용량도 확인한다.
- 도메인 변경 시 Caddy, 상태 검사와 함께 [서버 시작 옵션](../Dockerfile)의 `-origin`도 실제 HTTPS 출처로 변경한다.
