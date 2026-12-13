import { Vector3 } from 'three';

// Called after rendering, when the world and camera matrices are already current.
export function createSceneLabel(container, mesh, localX, localY) {
  const label = document.createElement('span');
  label.className = 'scene-action-label';
  label.hidden = true;
  container.appendChild(label);
  const point = new Vector3();
  const normal = new Vector3();
  const toCamera = new Vector3();
  let prevX, prevY;

  return (camera, width, height, text) => {
    let visible = mesh.material.opacity > 0.65;
    for (let obj = mesh; visible && obj; obj = obj.parent) visible = obj.visible;
    if (visible) {
      point.set(localX, localY, 0).applyMatrix4(mesh.matrixWorld);
      normal.set(0, 0, 1).transformDirection(mesh.matrixWorld);
      toCamera.setFromMatrixPosition(camera.matrixWorld).sub(point);
      visible = normal.dot(toCamera) > 0;
      point.project(camera);
      visible = visible && Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1;
    }
    if (label.hidden === visible) label.hidden = !visible;
    if (!visible) return;
    if (label.textContent !== text) label.textContent = text;
    const x = Math.round((1 + point.x) * width / 2);
    const y = Math.round((1 - point.y) * height / 2);
    if (x !== prevX || y !== prevY) {
      label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      prevX = x;
      prevY = y;
    }
  };
}
