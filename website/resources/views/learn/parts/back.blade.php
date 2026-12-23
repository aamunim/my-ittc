{{-- Where the page came from: above it on the website, in the bar at the top in the app. --}}
@section('up')<a class="back" href="{{ $to }}"><x-icon name="back"/><span>{{ $label ?? __('Back') }}</span></a>@endsection
