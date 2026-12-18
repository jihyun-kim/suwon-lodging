// client/src/components/ErrorBoundary.jsx
// 감싼 부분(지도)에서 오류가 나도 화면 전체가 하얗게 멈추지 않도록, 그 자리에만 오류 안내를 보여 준다
import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[지도 오류]', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="map-canvas">
        <div className="map-error">
          지도를 그리는 중 오류가 났습니다: {String(this.state.error.message || this.state.error)}
          <br />
          <button type="button" onClick={() => this.setState({ error: null })} style={{ marginTop: 8 }}>
            다시 그리기
          </button>
        </div>
      </div>
    );
  }
}
