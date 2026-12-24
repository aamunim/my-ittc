{{-- A file or link of a class, and below it its earlier versions and what can be changed. For staff, and for teachers ($me), who change only their own subjects' ($can). --}}
@php
    use App\Support\Local;
    $v = $i->version;
    $f = $v?->file;
    $teacher = $area === 'teachers' ? $me : null;
    $file = fn ($v, $more = []) => $teacher ? route('teachers.file', [$v] + $more) : route('staff.lms.file', [$v->file_id] + $more);
    $many = $i->versions->count() > 1;
@endphp
<li>
    <div class="line">@include('staff.repo.type', ['ext' => $f?->ext])<span class="grow">{{ $i->title }}<small>{{ $i->about() }}</small></span>
        @if ($i->kind === 'link')<a class="ract" href="{{ $i->link }}" target="_blank" rel="noopener noreferrer" aria-label="{{ __('Open the link') }}: {{ $i->title }}"><x-icon name="link"/></a>
        @elseif ($f)@if ($v->opens())<a class="ract" href="{{ $file($v) }}" target="_blank" rel="noopener" aria-label="{{ __('Open') }}: {{ $i->title }}"><x-icon name="eye"/></a>@endif <a class="ract" href="{{ $file($v, ['download' => 1]) }}" aria-label="{{ __('Download') }}: {{ $i->title }}"><x-icon name="down"/></a>@endif</div>
    @if ($can || $many)<details class="more"><summary>{{ $can ? __('Change').($many ? ', '.__('earlier versions') : '') : __('Earlier versions') }}</summary>
        @if ($many)
            <ul class="olds">@foreach ($i->versions->reverse() as $old)<li><span>{{ __('Version :n', ['n' => $n($i->versions->search(fn ($x) => $x->is($old)) + 1)]) }} <small>{{ $old->who }}, {{ Local::shortDate($old->created_at) }}</small></span><a href="{{ $file($old, ['download' => 1]) }}">{{ __('Download') }}</a>
                @if ($old->is($v))<em class="tag g">{{ __('In use') }}</em>@elseif ($can)<form method="post" action="{{ route("$area.use", $old) }}">@csrf<button class="link">{{ __('Use this again') }}</button></form>@if (! $teacher)<form method="post" action="{{ route("$area.use", $old) }}" data-ask="{{ __('Delete this earlier version? It stays in the trash for 30 days.') }}">@csrf @method('DELETE')<button class="link danger">{{ __('Delete') }}</button></form>@endif @endif</li>@endforeach</ul>
        @endif
        @if ($can)
        <form method="post" action="{{ route("$area.item", $i) }}" enctype="multipart/form-data">@csrf
            @if ($i->kind === 'link')<div class="field"><label for="l{{ $i->id }}">{{ __('Link') }}</label><input id="l{{ $i->id }}" name="link" value="{{ $i->link }}" maxlength="500" required></div>
            @else<div class="field"><label for="f{{ $i->id }}">{{ __('A newer version of the file') }}</label><input id="f{{ $i->id }}" type="file" name="file" accept="{{ $accept }}"><p class="hint">{{ __('The one now in use is kept and can be used again.') }}</p></div>@endif
            <div class="field"><label for="t{{ $i->id }}">{{ __('Title') }}</label><input id="t{{ $i->id }}" name="title" value="{{ $i->title }}" maxlength="200" required></div>
            <div class="pair">
                @if ($i->kind !== 'link')<div class="field"><label for="k{{ $i->id }}">{{ __('What it is') }}</label><select id="k{{ $i->id }}" name="kind">@foreach (Illuminate\Support\Arr::except(App\Models\Repo\Item::KINDS, 'link') as $key => $name)<option value="{{ $key }}" @selected($i->kind === $key)>{{ __($name) }}</option>@endforeach</select></div>@endif
                <div class="field"><label for="c{{ $i->id }}">{{ __('Class') }}</label><select id="c{{ $i->id }}" name="class">@foreach ($lectures as $l)<option value="{{ $l->id }}" @selected($l->is($lecture))>{{ $n($l->position) }}. {{ $l->name() }}</option>@endforeach</select></div>
            </div>
            <button class="btn small">{{ __('Save') }}</button>
        </form>
        @if (! $teacher || $i->isOf($teacher))<form class="gone" method="post" action="{{ route("$area.item", $i) }}" data-ask="{{ $many ? __(':title: delete it with its earlier versions? It stays in the trash for 30 days.', ['title' => $i->title]) : __(':title: delete it? It stays in the trash for 30 days.', ['title' => $i->title]) }}">@csrf @method('DELETE')<button class="link danger">{{ __('Delete') }}</button></form>@endif
        @endif
    </details>@endif
</li>
