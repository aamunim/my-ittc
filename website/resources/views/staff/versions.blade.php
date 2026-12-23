@if ($versions->isNotEmpty())
    <details class="versions">
        <summary>{{ __('Earlier versions (:versions)', ['versions' => App\Support\Local::digits($versions->count())]) }}</summary>
        <p class="hint">{{ __('Each time a text is changed the one before is kept here, up to the last 20. Pictures and PDFs are not kept.') }}</p>
        <ul class="box">
            @foreach ($versions as $v)
                <li>
                    <div>
                        <b>{{ __('Before :g on :createdat', ['createdat' => App\Support\Local::shortDate($v->created_at), 'g' => App\Support\Local::digits($v->created_at->format('g:i A'))]) }}</b>
                        <small>{{ __(':staffname then changed: :changed', ['staffname' => $v->staff_name, 'changed' => implode(', ', $v->changed)]) }}</small>
                        <details>
                            <summary>{{ __('What it said') }}</summary>
                            <dl>@foreach ($v->changed as $key => $label)<dt>{{ $label }}</dt><dd>{{ App\Support\Html::excerpt(App\Support\Rows::said($v->data[$key] ?? ''), 600) ?: __('Empty') }}</dd>@endforeach</dl>
                        </details>
                    </div>
                    <form method="post" action="{{ $to($v) }}" data-confirm="{{ __('Bring these texts back? The present ones stay in the earlier versions too.') }}">@csrf<button class="btn line small">{{ __('Bring back') }}</button></form>
                </li>
            @endforeach
        </ul>
    </details>
@endif
