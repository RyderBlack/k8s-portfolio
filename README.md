# Portfolio on Kubernetes, deployed with GitOps

My portfolio ([ryhad.com](https://ryhad.com/)) runs here on a local Kubernetes cluster (K3d).
I don't deploy anything by hand: I push a change to GitHub, and Argo CD applies it to the cluster.

This is a learning project, inspired by the *Inception-of-Things* subject from 42.

## Demo

[![Watch the demo](https://img.youtube.com/vi/hIZT3oNRTD8/maxresdefault.jpg)](https://youtu.be/hIZT3oNRTD8)

A 2-minute video: self-healing, release of a new version, and a pod blocked by a NetworkPolicy.

## Architecture

```mermaid
flowchart LR
    Dev["git push"] --> Git["GitHub repository"]
    Argo["Argo CD"] -->|"watches"| Git
    Argo -->|"applies the manifests"| Pods["2 portfolio pods"]
    Hub["Docker Hub"] -->|"provides the image"| Pods
    Nav["Browser"] -->|"localhost:8081"| Traefik
    Traefik -->|"port 8080"| Pods
    Other["Any other pod"] -.->|"blocked"| Pods
```

| Folder | Content |
|---|---|
| `app/` | The website and its `Dockerfile` |
| `manifests/` | Deployment, Service, Ingress and NetworkPolicy |
| `argocd/` | The Argo CD application that watches `manifests/` |

## What I tested

- **Self-healing:** if I delete a pod, Kubernetes creates a new one to always keep two running.
- **Git is the source of truth:** if I scale to 5 pods by hand, Argo CD goes back to the 2 pods defined in Git.
- **Rolling update:** when moving from v1 to v2, a new pod must be ready before an old one is removed.
- **Rollback:** a `git revert` is enough to go back to v1, and the history keeps track of the change.

## Security

- **No root:** NGINX runs as an unprivileged user on port 8080. Kubernetes refuses to start the container as root.
- **Reduced privileges:** no Linux capabilities, no privilege escalation, and the default seccomp profile.
- **Filtered network:** only Traefik can reach the pods, and only on port 8080. The pods cannot open any outgoing connection.

To check the filtering, I start a pod in another namespace:

```bash
kubectl run intruder -n default --rm -i --restart=Never \
  --image=ryderblack/portfolio:v2 --command -- \
  wget -T 4 -S -O /dev/null http://portfolio.dev
```

Result: `Connection refused`, while the website still works in the browser.

## Run the project

You need Docker, `kubectl` and [k3d](https://k3d.io/).

```bash
# 1. Create the cluster
k3d cluster create portfolio --agents 1 --api-port 127.0.0.1:6550 -p "127.0.0.1:8081:80@loadbalancer"

# 2. Install Argo CD and wait until it is ready
kubectl create namespace argocd
kubectl apply -n argocd --server-side --force-conflicts \
  -f https://raw.githubusercontent.com/argoproj/argo-cd/v3.6.7/manifests/install.yaml
kubectl wait -n argocd --for=condition=Available deployment --all --timeout=300s

# 3. Deploy the portfolio
kubectl apply -f argocd/application.yaml
```

After a minute or two, the website is available at <http://localhost:8081>.

To remove everything: `k3d cluster delete portfolio`.

## Release a new version

1. Build and push the image with a new tag, for example `v3`.
2. Change the tag in `manifests/deployment.yaml`.
3. Run `git push`: Argo CD does the rest.

## Limitations

- The cluster is local: it has no HTTPS or domain name, and everything stops when my PC does.
- The image is built by hand. The next logical step would be to build and scan it automatically with GitHub Actions.
