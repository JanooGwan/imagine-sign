# Meetly와 SignPen 임시 도메인 연결

[전환 스크립트](shared-caddy.sh)는 Ubuntu VM에서 기존 단일 사이트 프록시를 두 호스트용 Caddy로 한 번 교체한다. 두 앱과 데이터베이스는 계속 실행된다. 80·443 포트를 넘기는 동안 기존 접속이 끊길 수 있으므로 트래픽이 적은 시간에 실행한다. 첫 실행에서 인증서가 발급되면 임시 주소는 인터넷에 공개된다. SignPen 응답에 추가하는 `X-Robots-Tag: noindex`는 검색엔진에 색인 제외를 요청하며 접근을 제한하지 않는다.

## 적용 전

두 도메인이 같은 VM을 가리키고 HTTP·HTTPS에 접근할 수 있는지 확인한다. 3000과 3100은 로컬용으로 유지한다. 기존 Caddy 버전은 2.11.9이며 `caddy reverse-proxy`로 시작한 상태다. 스크립트는 기존 이미지 ID와 인증서 볼륨을 재사용한다. 준비 단계에서 컨테이너 구성, 두 앱, 기존 HTTPS, 새 Caddyfile을 검사한다.

## 실행

검토한 커밋의 파일과 SHA-256을 대조한 후 다음 명령을 사용한다. Ubuntu 호스트의 systemd에서 실행하므로 SSH가 끊겨도 작업이 계속된다.

```sh
sudo install -m 700 deploy/shared-caddy.sh /root/signpen-switch.sh
sudo systemd-run --unit=signpen-switch --collect --wait /bin/bash /root/signpen-switch.sh
sudo journalctl -u signpen-switch --no-pager -n 30
```

## 결과와 복구

- `READY` 두 호스트의 로컬 HTTPS 응답과 SignPen 한국어 페이지를 확인했다. SignPen 컨테이너에 자동 재시작 정책을 적용했다. 외부에서도 두 URL을 확인한다.
- `RESTORED` 새 프록시 전환 실패 또는 수동 복구 후 기존 프록시에서 Meetly HTTPS 200을 확인했다.
- `PENDING` Meetly가 정상이고 SignPen의 인증서 또는 라우팅 확인이 지연됐다. 새 프록시는 유지한다. 재실행하지 말고 `sudo docker logs --tail 40 signpen-caddy`로 원인을 확인한다. 해결 후 `sudo docker update --restart unless-stopped inky-check`로 재시작 정책을 적용한다.
- `STOP` 사전 조건이 맞지 않는다. 기존 프록시와 설정 디렉터리를 삭제하지 말고 메시지를 확인한다.
- `URGENT` 자동 복구 확인에 실패했다. 즉시 컨테이너 상태와 로그를 확인한다.

기존 프록시와 인증서 볼륨을 삭제하지 않는다. 전환이 끝난 뒤 기존 프록시만 다시 사용하려면 아래 명령을 실행한다. 이 작업은 SignPen의 외부 접속을 중단한다.

```sh
sudo bash /root/signpen-switch.sh rollback
```

새 설정은 호스트의 `/etc/signpen-proxy/Caddyfile`에 저장된다. 이후 설정을 변경할 때는 백업하고 [Caddy 검증 및 다시 불러오기](https://caddyserver.com/docs/command-line#caddy-reload)를 사용한다. 관리 소켓은 컨테이너 내부에 둔다.

```sh
sudo docker exec signpen-caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile &&
sudo docker exec signpen-caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```
