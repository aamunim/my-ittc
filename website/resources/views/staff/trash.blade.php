@extends('staff.layout')
@section('title', 'ট্র্যাশ')
@php use App\Support\{Local, Trash}; @endphp
@section('content')
    <h1>ট্র্যাশ</h1>
    <p class="lead">মোছা জিনিস {{ Local::digits(Trash::DAYS) }} দিন এখানে থাকে, তারপর নিজে থেকে একেবারে মুছে যায়।</p>
    @if ($records->isEmpty())
        <p>ট্র্যাশ খালি।</p>
    @else
        <form id="bulk" method="post" action="{{ route('staff.trash.restore') }}">@csrf</form>
        <form id="wipe" method="post" action="{{ route('staff.trash') }}">@csrf @method('DELETE')</form>
        <label class="check all"><input type="checkbox" data-all autocomplete="off"> এই পাতার সব বাছুন</label>
        <ul class="records box">
            @foreach ($records as $name => $r)
                @php [$icon, $what, $title] = Trash::describe(explode('-', $name)[0], $r); @endphp
                <li>
                    <input type="checkbox" form="bulk" name="names[]" value="{{ $name }}" aria-label="{{ $title }}: বাছুন" autocomplete="off">
                    <span class="mark"><x-icon :name="$icon"/></span>
                    <div class="grow"><b>{{ $title }}</b><small>{{ $what }}, আর {{ Local::digits(Trash::daysLeft($r->deleted_at)) }} দিন থাকবে</small></div>
                    <form method="post" action="{{ route('staff.trash.restore') }}">@csrf<input type="hidden" name="names[]" value="{{ $name }}"><button class="btn line small" aria-label="{{ $title }}: ফেরান">ফেরান</button></form>
                </li>
            @endforeach
        </ul>
        <div class="bulk" hidden>
            <b></b>
            <button class="btn small" form="bulk">ফেরান</button>
            <button type="button" class="btn small" data-wipe="বাছাই করাগুলো একেবারে মুছে ফেলবেন? আর ফেরানো যাবে না।">একেবারে মুছুন</button>
        </div>
        {{ $pages->links('parts.pages') }}
    @endif
@endsection
