{{-- A class held on a day without one; the teacher says which it was. --}}
<section class="say warn-say found"><p><b>{{ __('You held a class on :day. Which one was it?', ['day' => App\Support\Learn::day($f->day)]) }}</b> {{ $f->about() }}</p>
    <form method="post" action="{{ route('learn.held', $f->id) }}" class="quick">@csrf
        @foreach ($choices as $x)<button name="pick" value="{{ $x->class->id }}/{{ $x->day }}"><b>{{ $x->title }}</b><span>{{ $x->sub }}</span></button>@endforeach
        <button name="pick" value="extra"><b>{{ __('An extra class') }}</b><span>{{ __('It is counted too') }}</span></button>
        <button name="pick" value="none"><b>{{ __('Not a class') }}</b><span>{{ __('Nothing is counted') }}</span></button>
    </form>
</section>
